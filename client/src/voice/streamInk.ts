// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Drawing on a shared screen (ADR 0182): who watches it draws lines, or
 * presses once to point at something. All of it goes away by itself. Lines
 * travel as encrypted data messages of the call, like the whiteboard's
 * (ADR 0133), and are kept nowhere.
 *
 * The one who shares decides whether others may draw. Every device drops
 * lines on a stream whose sharer said no, so a changed app cannot draw for
 * the others. Someone who missed the no is told again when they draw.
 *
 * Points are whole numbers from 0 to SCALE across and down the picture, so a
 * line lies on the same thing on every screen.
 */
import { useSyncExternalStore } from 'react'
import { onCallChange } from './call'

export const INK_TOPIC = 'nosilence.ink'
export const SCALE = 10_000
/** The pens, by index; the styles have each as `--pen-…`. */
export const PENS = ['red', 'yellow', 'green', 'blue', 'white'] as const
/** A finished line stays this long, then fades. */
export const STAY_MS = 5000
export const FADE_MS = 1000
/** A line ends after this many points. */
export const MAX_POINTS = 1000
/** Lines of one person at a time: more than a hand draws in that time. */
const MAX_LINES = 60
const SEND_MS = 50

export type Line = {
  id: string
  by: string
  /** Whose stream it lies on. */
  on: string
  pen: number
  /** x, y, x, y… One point alone, finished: "look here". */
  points: number[]
  done: boolean
  /** When its last piece came (this device's clock). */
  at: number
}

type Message =
  | { v: 1; t: 'line'; on: string; id: string; pen: number; points: number[]; done: boolean }
  | { v: 1; t: 'undo'; id: string }
  /** From the one who shares, about their own stream. */
  | { v: 1; t: 'may'; draw: boolean }

type Attached = {
  selfId: string
  nameOf: (identity: string) => string
  /** To everyone in the call, or to one person. */
  send: (data: Uint8Array<ArrayBuffer>, to?: string) => Promise<void>
  /** Someone drew on the user's stream, the first time in this share. */
  onDrawn?: (name: string) => void
}

let attached: Attached | undefined
let lines: Line[] = []
/** The people who said no to drawing on their stream. */
let closed = new Set<string>()
/** The user shares, and lets others draw. */
let mine = { sharing: false, draw: true }
let told = false
let version = 0
const listeners = new Set<() => void>()
const encoder = new TextEncoder()
const decoder = new TextDecoder()

let sweeper: number | undefined

function changed() {
  version++
  // Also gone where nobody looks at the stream.
  window.clearTimeout(sweeper)
  if (lines.length) sweeper = window.setTimeout(() => sweep(), STAY_MS + FADE_MS)
  listeners.forEach((l) => l())
}

function send(message: Message, to?: string) {
  void attached?.send(encoder.encode(JSON.stringify(message)), to).catch(() => {})
}

/** Lines that are over leave the list. */
function sweep(now = Date.now()) {
  lines = lines.filter((l) => now - l.at < STAY_MS + FADE_MS)
}

/** How much of a line is left to see, 1 to 0. */
export const strength = (l: Line, now: number) =>
  Math.max(0, Math.min(1, (STAY_MS + FADE_MS - (now - l.at)) / FADE_MS))

/** The lines on `on`'s stream, oldest first. */
export function linesOn(on: string, now = Date.now()): readonly Line[] {
  sweep(now)
  return lines.filter((l) => l.on === on)
}

/** Where a picture lies in a box it is fitted into (`object-fit: contain`). */
export function pictureIn(
  box: { width: number; height: number },
  picture: { w: number; h: number },
) {
  const { width: W, height: H } = box
  if (!picture.w || !picture.h) return { left: 0, top: 0, width: W, height: H }
  const scale = Math.min(W / picture.w, H / picture.h)
  const width = picture.w * scale
  const height = picture.h * scale
  return { left: (W - width) / 2, top: (H - height) / 2, width, height }
}

export const nameOf = (identity: string) => attached?.nameOf(identity) ?? ''

export const mayDraw = (on: string) =>
  on === attached?.selfId ? mine.draw : !!attached && !closed.has(on)

/** A pen that is this user's own until they choose another. */
export function firstPen() {
  let h = 0
  for (const c of attached?.selfId ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % PENS.length
}

// The line under the user's hand: what of it has been sent.
let own: { line: Line; sent: number; timer: number | undefined } | undefined

function flush() {
  if (!own) return
  window.clearTimeout(own.timer)
  own.timer = undefined
  const { line } = own
  const points = line.points.slice(own.sent)
  if (!points.length && !line.done) return
  own.sent = line.points.length
  send({ v: 1, t: 'line', on: line.on, id: line.id, pen: line.pen, points, done: line.done })
}

/** Starts a line; false when it may not be. */
export function beginLine(on: string, pen: number, x: number, y: number) {
  if (!attached || !mayDraw(on)) return false
  endLine()
  sweep()
  const line: Line = {
    id: crypto.randomUUID(),
    by: attached.selfId,
    on,
    pen,
    points: [x, y],
    done: false,
    at: Date.now(),
  }
  lines.push(line)
  own = { line, sent: 0, timer: undefined }
  changed()
  return true
}

export function extendLine(x: number, y: number) {
  if (!own) return
  const p = own.line.points
  // Too small a step to see.
  if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < SCALE * 0.002) return
  p.push(x, y)
  own.line.at = Date.now()
  if (p.length >= MAX_POINTS * 2) endLine()
  else own.timer ??= window.setTimeout(flush, SEND_MS)
  changed()
}

export function endLine() {
  if (!own) return
  own.line.done = true
  own.line.at = Date.now()
  flush()
  own = undefined
  changed()
}

/** Takes away the user's last line still to be seen. */
export function undoLine() {
  endLine()
  sweep()
  const last = lines.findLast((l) => l.by === attached?.selfId)
  if (!last) return
  lines = lines.filter((l) => l !== last)
  send({ v: 1, t: 'undo', id: last.id })
  changed()
}

/** The user's own share: whether it runs, and whether others may draw on it. */
export function reportOwnShare(sharing: boolean, draw: boolean) {
  const before = mine
  mine = { sharing, draw }
  if (!attached) return
  if (!sharing || !draw) drop((l) => l.on === attached!.selfId)
  if (!sharing) told = false
  if (sharing && (!before.sharing || before.draw !== draw)) send({ v: 1, t: 'may', draw })
  changed()
}

function drop(which: (l: Line) => boolean) {
  if (own && which(own.line)) {
    window.clearTimeout(own.timer)
    own = undefined
  }
  lines = lines.filter((l) => !which(l))
}

/** Someone joined: they learn that this stream is not to be drawn on. */
export function someoneJoinedInk(identity: string) {
  if (mine.sharing && !mine.draw) send({ v: 1, t: 'may', draw: false }, identity)
}

/** Someone left: what they said about their stream goes with them. */
export function someoneLeftInk(identity: string) {
  closed.delete(identity)
  drop((l) => l.on === identity || l.by === identity)
  changed()
}

const validPoints = (p: unknown): p is number[] =>
  Array.isArray(p) &&
  p.length % 2 === 0 &&
  p.length <= MAX_POINTS * 2 &&
  p.every((n) => Number.isInteger(n) && n >= 0 && n <= SCALE)

/** A message from the call. */
export function receiveInk(data: Uint8Array, from: string | undefined) {
  if (!from || !attached || from === attached.selfId) return
  let m: Message
  try {
    m = JSON.parse(decoder.decode(data)) as Message
  } catch {
    return
  }
  if (m?.v !== 1) return

  if (m.t === 'may') {
    if (m.draw === false) {
      closed.add(from)
      drop((l) => l.on === from)
    } else closed.delete(from)
    return changed()
  }
  if (m.t === 'undo') {
    // Only one's own.
    drop((l) => l.id === m.id && l.by === from)
    return changed()
  }
  if (m.t !== 'line' || typeof m.id !== 'string' || typeof m.on !== 'string') return
  if (!validPoints(m.points)) return
  if (!mayDraw(m.on)) {
    // They missed the no.
    if (m.on === attached.selfId && mine.sharing) send({ v: 1, t: 'may', draw: false }, from)
    return
  }
  if (m.on === attached.selfId && !mine.sharing) return
  sweep()
  let line = lines.find((l) => l.id === m.id)
  if (line && (line.by !== from || line.on !== m.on || line.done)) return
  if (!line) {
    if (!Number.isInteger(m.pen) || !PENS[m.pen] || !m.points.length) return
    if (lines.filter((l) => l.by === from).length >= MAX_LINES) return
    line = { id: m.id, by: from, on: m.on, pen: m.pen, points: [], done: false, at: 0 }
    lines.push(line)
  }
  if (line.points.length + m.points.length <= MAX_POINTS * 2) line.points.push(...m.points)
  line.done = m.done === true
  line.at = Date.now()
  if (m.on === attached.selfId && !told) {
    told = true
    attached.onDrawn?.(attached.nameOf(from))
  }
  changed()
}

/** The call's data messages; returns what takes them away again. */
export function attachInk(a: Attached) {
  attached = a
  if (mine.sharing) send({ v: 1, t: 'may', draw: mine.draw })
  changed()
  return () => {
    if (attached === a) attached = undefined
  }
}

function reset() {
  drop(() => true)
  closed = new Set()
  mine = { ...mine, sharing: false }
  told = false
  changed()
}
// A call ending (or a new one) forgets everything.
onCallChange(reset)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
/** Changes with every line, piece or no. */
export const useInk = () => useSyncExternalStore(subscribe, () => version)

/** Tests: everything back to the start. */
export function resetInkForTests() {
  attached = undefined
  mine = { sharing: false, draw: true }
  reset()
}
