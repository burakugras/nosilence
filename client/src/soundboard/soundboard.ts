// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sound effects in a call (ADR 0052). Playing one sends a short message to
 * the call, encrypted with the call's key like its media (LiveKit's data
 * encryption with our MLS keys); every device then plays the sound itself.
 * So each listener decides: their own volume, effects off, deafened.
 *
 * The listener also keeps the limits, since no server sees the messages: one
 * effect from a person every few seconds, at most two at once, nothing from
 * people the user blocked, nothing when the community turned effects off.
 */
import { useSyncExternalStore } from 'react'
import { onUserEvent } from '../gateway/userLive'
import { isBlocked } from '../social/friendsStore'
import { getSoundSettings } from '../sounds/sounds'
import { getControls } from '../voice/callState'
import { effectById, LONGEST, playEffect, type EffectId } from './effects'

export const SOUND_TOPIC = 'nosilence.sound'
/** Between two effects from one person. */
export const COOLDOWN_MS = 3000
/** Effects heard at once. */
const AT_ONCE = 2
/** How long the effect shows on the person's card. */
const SHOWN_MS = 2500

type Attached = {
  send: (data: Uint8Array<ArrayBuffer>) => Promise<void>
  communityId: string
  selfId: string
}

type State = {
  attached?: Attached
  /** The community allows effects in its calls. */
  allowed: boolean
  /** The user may play the next one from this time (ms). */
  readyAt: number
  /** Who played what, for their card: identity → emoji. */
  shown: ReadonlyMap<string, string>
}

let state: State = { allowed: false, readyAt: 0, shown: new Map() }
const listeners = new Set<() => void>()
const lastFrom = new Map<string, number>()
let playing = 0

function set(change: Partial<State>) {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** The message for an effect. Unknown fields are left for newer apps. */
export const encodeSound = (id: string): Uint8Array<ArrayBuffer> =>
  encoder.encode(JSON.stringify({ v: 1, sound: id }))

export function decodeSound(data: Uint8Array): EffectId | undefined {
  try {
    const msg = JSON.parse(decoder.decode(data)) as { v?: unknown; sound?: unknown }
    return msg.v === 1 && typeof msg.sound === 'string' ? effectById(msg.sound)?.id : undefined
  } catch {
    return undefined
  }
}

function show(identity: string, emoji: string) {
  const shown = new Map(state.shown)
  shown.set(identity, emoji)
  set({ shown })
  setTimeout(() => {
    if (state.shown.get(identity) !== emoji) return
    const next = new Map(state.shown)
    next.delete(identity)
    set({ shown: next })
  }, SHOWN_MS)
}

function hear(id: EffectId) {
  const s = getSoundSettings()
  if (!s.effects || getControls().deafened || playing >= AT_ONCE) return
  playing++
  setTimeout(() => playing--, LONGEST * 1000)
  playEffect(id, s.effectsVolume)
}

/** A call's room is ready to carry effects. Returns a function to detach it. */
export function attachSoundboard(attached: Attached, allowed: boolean): () => void {
  lastFrom.clear()
  set({ attached, allowed, readyAt: 0, shown: new Map() })
  return () => {
    if (state.attached !== attached) return
    set({ attached: undefined, allowed: false, shown: new Map() })
  }
}

/** An effect message from someone in the call (`from`: their identity). */
export function receiveSound(data: Uint8Array, from: string | undefined, now = Date.now()) {
  if (!from || !state.attached || !state.allowed || isBlocked(from)) return
  const id = decodeSound(data)
  if (!id) return
  // A little slack: messages can bunch up on the way.
  if (now - (lastFrom.get(from) ?? -Infinity) < COOLDOWN_MS - 500) return
  lastFrom.set(from, now)
  show(from, effectById(id)!.emoji)
  hear(id)
}

/** Plays an effect for everyone in the call; false if it cannot now. */
export async function playSound(id: EffectId, now = Date.now()): Promise<boolean> {
  const { attached, allowed, readyAt } = state
  if (!attached || !allowed || now < readyAt) return false
  set({ readyAt: now + COOLDOWN_MS })
  try {
    await attached.send(encodeSound(id))
  } catch {
    set({ readyAt: 0 })
    return false
  }
  show(attached.selfId, effectById(id)!.emoji)
  hear(id)
  return true
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useSoundboard = () => useSyncExternalStore(subscribe, () => state)

// The owner turned effects on or off while the call goes on.
onUserEvent((event, payload) => {
  if (event !== 'sound_effects_changed') return
  const p = payload as { community_id?: string; sound_effects?: boolean }
  if (state.attached && p.community_id === state.attached.communityId)
    set({ allowed: p.sound_effects === true })
})

/** Tests only. */
export function resetSoundboardForTests() {
  lastFrom.clear()
  playing = 0
  state = { allowed: false, readyAt: 0, shown: new Map() }
}
