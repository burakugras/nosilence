// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What travels inside a sealed message, read with care (ADR 0191). The server
 * cannot look inside, so nothing has checked it: a member's changed app may
 * have sealed anything with the right key. Everything the screens get is made
 * here, field by field; what is not as it should be is left out.
 */
import type { AttachmentMeta } from '../attachments/files'
import { MAX_DESCRIPTION, MAX_SITE, MAX_TITLE } from '../links/limits'
import { MAX_MESSAGE } from '../validation'

export type SealedFile = Omit<AttachmentMeta, 'url'>

/** What travels inside the ciphertext. */
export type Inside = {
  v: 1
  t: string
  /** Who sealed it, their account's id (ADR 0202); missing in older ones. */
  u?: string
  a?: SealedFile[]
  /** A poll's options (ADR 0039); the text is its question. */
  p?: string[]
  /** The card of the first link (ADR 0041): its picture is a file like `a`'s. */
  l?: { u: string; t: string; d?: string; s?: string; i?: SealedFile }
  /** Forwarded (ADR 0043): where from, when, and its page there. */
  f?: { n: string; at: string; h?: string; c?: string; k?: string }
  /** A community sticker's id (ADR 0065). */
  s?: string
}

/**
 * The longest text shown. A community's emoji is up to 11 times longer sealed
 * (`<:name:id>`) than as it was typed (`:name:`).
 */
export const MAX_SEALED_TEXT = MAX_MESSAGE * 11
// More than the app ever sends, so that a later version may send a few more.
const MAX_SEALED_FILES = 20
const MAX_OPTIONS = 50

const ID = /^[0-9a-f-]{36}$/
const TYPE = /^[\w.+-]+\/[\w.+-]+/
// Pages inside the app only: a channel's or a conversation's.
const APP_PAGE =
  /^\/(c\/[0-9a-f-]{36}\/[0-9a-f-]{36}|messages\/[0-9a-f-]{36})\?m=[0-9a-f-]{36}(&t=[0-9a-f-]{36})?$/
// Control characters, and those that turn the direction of what follows:
// "photo\u202Egnp.exe" reads as "photoexe.png". Joined emoji stay whole.
const TURNING = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu

type Fields = Record<string, unknown>
const isFields = (x: unknown): x is Fields =>
  typeof x === 'object' && x !== null && !Array.isArray(x)

// A tower of marks on one letter is drawn over the messages above (ADR 0196);
// real words pile up to four.
const TOWER = /(\p{M}{4})\p{M}+/gu
export const withoutTowers = (text: string) => text.replace(TOWER, '$1')

/** One line of someone's words: no turning characters, at most `max` long. */
const line = (x: unknown, max: number) =>
  typeof x === 'string'
    ? [...withoutTowers(x.slice(0, max * 2).replace(TURNING, ''))].slice(0, max).join('')
    : ''

const within = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && x >= min && x <= max

function readFile(x: unknown): SealedFile | undefined {
  if (!isFields(x) || typeof x.id !== 'string' || !x.id || x.id.length > 64) return undefined
  const file: SealedFile = {
    id: x.id,
    name: line(x.name, 255) || 'file',
    type:
      typeof x.type === 'string' && x.type.length <= 200 && TYPE.test(x.type)
        ? x.type
        : 'application/octet-stream',
    size: within(x.size, 0, Number.MAX_SAFE_INTEGER) ? x.size : 0,
    key: line(x.key, 100),
    iv: line(x.iv, 100),
  }
  if (within(x.width, 1, 100_000) && within(x.height, 1, 100_000)) {
    file.width = x.width
    file.height = x.height
  }
  if (within(x.duration, 0, 86_400)) file.duration = x.duration
  if (typeof x.peaks === 'string' && x.peaks.length <= 1000) file.peaks = x.peaks
  if (x.animated === true) file.animated = true
  return file
}

/** A card only for a link that is in the text: one sees where it goes. */
function readCard(x: unknown, text: string): Inside['l'] {
  if (!isFields(x) || typeof x.u !== 'string' || typeof x.t !== 'string') return undefined
  if (!/^https:\/\//i.test(x.u) || !text.includes(x.u)) return undefined
  const picture = readFile(x.i)
  return {
    u: x.u,
    t: line(x.t, MAX_TITLE),
    ...(typeof x.d === 'string' ? { d: line(x.d, MAX_DESCRIPTION) } : {}),
    ...(typeof x.s === 'string' ? { s: line(x.s, MAX_SITE) } : {}),
    ...(picture ? { i: picture } : {}),
  }
}

function readForward(x: unknown): Inside['f'] {
  if (!isFields(x) || typeof x.n !== 'string' || typeof x.at !== 'string') return undefined
  if (Number.isNaN(Date.parse(x.at))) return undefined
  const from = { n: line(x.n, 200), at: x.at }
  if (typeof x.h !== 'string' || !APP_PAGE.test(x.h)) return from
  return {
    ...from,
    h: x.h,
    ...(typeof x.c === 'string' ? { c: x.c } : {}),
    ...(typeof x.k === 'string' ? { k: x.k } : {}),
  }
}

/** A sealed content as the app may use it; null when it is none. */
export function readInside(x: unknown): Inside | null {
  if (!isFields(x) || x.v !== 1 || typeof x.t !== 'string') return null
  const text = withoutTowers(x.t.slice(0, MAX_SEALED_TEXT))
  const inside: Inside = { v: 1, t: text }
  if (typeof x.u === 'string' && ID.test(x.u)) inside.u = x.u
  if (Array.isArray(x.a))
    inside.a = x.a.slice(0, MAX_SEALED_FILES).flatMap((f) => readFile(f) ?? [])
  // Every option keeps its place: votes are counted by it.
  if (Array.isArray(x.p))
    inside.p = x.p
      .slice(0, MAX_OPTIONS)
      .map((o) => (typeof o === 'string' ? withoutTowers(o.slice(0, 2000)) : ''))
  const card = readCard(x.l, text)
  if (card) inside.l = card
  const forward = readForward(x.f)
  if (forward) inside.f = forward
  if (typeof x.s === 'string' && ID.test(x.s)) inside.s = x.s
  return inside
}
