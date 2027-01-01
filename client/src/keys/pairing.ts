// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Pairing a device with another of the user's devices (ADR 0050): the
 * confirmed device sends the call identity secret to the new one, after the
 * user saw the same seven emoji on both. The server passes the messages
 * along and cannot read them; the new device commits to its key first, so
 * whoever is in the middle cannot pick keys that give the same emoji.
 *
 * New device: request (commitment) → answer (existing device's key) →
 * reveal (both keys) → identity (sealed secret).
 */
import { useSyncExternalStore } from 'react'
import { sendPairing, type PairingMessage } from '../api/identity'
import type { Pairing } from '../e2ee/mls-pkg/nosilence_mls'
import { loadWasm } from '../e2ee/wasm'
import { onUserEvent, whenUserLive } from '../gateway/userLive'
import { fromBase64, toBase64 } from './base64'
import { acceptPairedIdentity, identitySecret } from './identity'

export type PairingView =
  | { role: 'new'; phase: 'waiting' | 'compare' | 'done' | 'failed'; emoji?: number[] }
  | { role: 'existing'; phase: 'asked' | 'compare' | 'done'; emoji?: number[] }
  | null

/** How long a request waits for an answer. */
const WAIT_MS = 2 * 60_000

type Active = {
  id: string
  role: 'new' | 'existing'
  pairing?: Pairing
  /** The new device's commitment (on the existing device). */
  commitment?: Uint8Array
  timer?: ReturnType<typeof setTimeout>
  /** Taken up: an answer is on its way, or one was taken. Only one is (ADR 0208). */
  answered?: boolean
}

let view: PairingView = null
let active: Active | undefined
const listeners = new Set<() => void>()

const api = { sendPairing }

/** Tests only: other calls to the server. */
export function setPairingApiForTests(next: Partial<typeof api>) {
  Object.assign(api, next)
}

function show(next: PairingView) {
  view = next
  listeners.forEach((l) => l())
}

export const usePairing = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => view,
  )

function end(next: PairingView = null) {
  if (active?.timer) clearTimeout(active.timer)
  active?.pairing?.free()
  active = undefined
  show(next)
}

const send = (step: PairingMessage['step'], data?: Uint8Array) =>
  active && api.sendPairing({ pairing: active.id, step, data: data && toBase64(data) })

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Nobody answers, or goes on: it ends by itself. */
function arm(a: Active, next: PairingView) {
  a.timer = setTimeout(() => {
    void send('cancel')?.catch(() => undefined)
    end(next)
  }, WAIT_MS)
}

/** On a device without the identity: asks the user's other devices for it. */
export async function startPairing() {
  end()
  const { Pairing } = await loadWasm()
  // Pressed twice: one is under way.
  if (active) return
  const pairing = new Pairing(true)
  active = { id: randomId(), role: 'new', pairing }
  arm(active, { role: 'new', phase: 'failed' })
  show({ role: 'new', phase: 'waiting' })
  await whenUserLive()
  // Cancelled, or started again, while waiting.
  if (active?.pairing === pairing) await send('request', pairing.commitment)
}

/** On the existing device: the user wants to go on with a request. */
export async function answerPairing() {
  const a = active
  if (a?.role !== 'existing' || a.answered || !identitySecret()) return
  a.answered = true
  const { Pairing } = await loadWasm()
  if (active !== a) return
  a.pairing = new Pairing(false)
  await send('answer', a.pairing.public)
}

/** On the existing device: the user saw the same emoji on both screens. */
export async function confirmPairing() {
  const secret = identitySecret()
  if (active?.role !== 'existing' || !active.pairing || !secret) return
  await send('identity', active.pairing.sealIdentity(secret))
  end({ role: 'existing', phase: 'done' })
}

/** Either side: stop (the emoji differ, or the user changed their mind). */
export async function cancelPairing() {
  await send('cancel')?.catch(() => undefined)
  end()
}

/** Closes a finished or failed pairing's view. */
export const closePairing = () => end()

export async function applyPairingMessage(message: PairingMessage) {
  const data = message.data ? fromBase64(message.data) : undefined
  if (message.step === 'request') {
    // Another device asks; only a confirmed device that is not busy answers. A
    // request nobody took up yet makes way: the new device was loaded again.
    if (!identitySecret() || !data) return
    if (active && (active.role === 'new' || active.answered)) return
    end()
    active = { id: message.pairing, role: 'existing', commitment: data }
    arm(active, null)
    show({ role: 'existing', phase: 'asked' })
    return
  }
  if (!active || active.id !== message.pairing) return
  if (message.step === 'cancel') {
    end(active.role === 'new' ? { role: 'new', phase: 'failed' } : null)
    return
  }
  try {
    if (active.role === 'new') await onNewDevice(message.step, data)
    else onExistingDevice(message.step, data)
  } catch {
    await cancelPairing()
    if (message.step === 'identity') show({ role: 'new', phase: 'failed' })
  }
}

async function onNewDevice(step: PairingMessage['step'], data?: Uint8Array) {
  const a = active
  const pairing = a?.pairing
  if (!pairing || !data) return
  if (step === 'answer' && !a.answered) {
    // The first device to answer; the others see the reveal is not for them.
    // Closed before the reveal is sent, however long that takes: whoever knows
    // this device's key must not answer any more (ADR 0208).
    a.answered = true
    pairing.setOther(data, undefined)
    await send('reveal', Uint8Array.of(...pairing.public, ...data))
    if (active !== a) return
    show({ role: 'new', phase: 'compare', emoji: Array.from(pairing.emoji()) })
  }
  if (step === 'identity' && view?.phase === 'compare') {
    const ok = await acceptPairedIdentity(pairing.openIdentity(data))
    end({ role: 'new', phase: ok ? 'done' : 'failed' })
  }
}

function onExistingDevice(step: PairingMessage['step'], data?: Uint8Array) {
  const pairing = active?.pairing
  if (step !== 'reveal' || !pairing || !data || data.length !== 64) return
  const mine = pairing.public
  if (!data.slice(32).every((b, i) => b === mine[i])) {
    // Another of the user's devices answered first.
    end()
    return
  }
  pairing.setOther(data.slice(0, 32), active?.commitment)
  show({ role: 'existing', phase: 'compare', emoji: Array.from(pairing.emoji()) })
}

onUserEvent((event, payload) => {
  if (event === 'pairing') void applyPairingMessage(payload as PairingMessage)
})

/** Tests only. */
export function resetPairingForTests() {
  end()
}

/**
 * The 64 emoji (with the ids of their names to read aloud) the seven numbers stand for. All
 * from Unicode 11 or earlier, so Windows 10 draws them.
 */
export const PAIRING_EMOJI = [
  ['🐶', 'dog'],
  ['🐱', 'cat'],
  ['🦁', 'lion'],
  ['🐎', 'horse'],
  ['🦄', 'unicorn'],
  ['🐷', 'pig'],
  ['🐘', 'elephant'],
  ['🐰', 'rabbit'],
  ['🐼', 'panda'],
  ['🐓', 'rooster'],
  ['🐧', 'penguin'],
  ['🐢', 'turtle'],
  ['🐟', 'fish'],
  ['🐙', 'octopus'],
  ['🦋', 'butterfly'],
  ['🌷', 'flower'],
  ['🌳', 'tree'],
  ['🌵', 'cactus'],
  ['🍄', 'mushroom'],
  ['🌏', 'globe'],
  ['🌙', 'moon'],
  ['☁️', 'cloud'],
  ['🔥', 'fire'],
  ['🍌', 'banana'],
  ['🍎', 'apple'],
  ['🍓', 'strawberry'],
  ['🌽', 'corn'],
  ['🍕', 'pizza'],
  ['🎂', 'cake'],
  ['❤️', 'heart'],
  ['😀', 'smiley'],
  ['🤖', 'robot'],
  ['🎩', 'hat'],
  ['👓', 'glasses'],
  ['🔧', 'spanner'],
  ['🎅', 'santa'],
  ['👍', 'thumbs_up'],
  ['☂️', 'umbrella'],
  ['⌛', 'hourglass'],
  ['⏰', 'clock'],
  ['🎁', 'gift'],
  ['💡', 'light_bulb'],
  ['📕', 'book'],
  ['✏️', 'pencil'],
  ['📎', 'paperclip'],
  ['✂️', 'scissors'],
  ['🔒', 'lock'],
  ['🔑', 'key'],
  ['🔨', 'hammer'],
  ['☎️', 'telephone'],
  ['🏁', 'flag'],
  ['🚂', 'train'],
  ['🚲', 'bicycle'],
  ['✈️', 'aeroplane'],
  ['🚀', 'rocket'],
  ['🏆', 'trophy'],
  ['⚽', 'ball'],
  ['🎸', 'guitar'],
  ['🎺', 'trumpet'],
  ['🔔', 'bell'],
  ['⚓', 'anchor'],
  ['🎧', 'headphones'],
  ['📁', 'folder'],
  ['📌', 'pin'],
] as const
