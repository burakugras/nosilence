// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the ongoing call reports to the rest of the app (ADR 0016): encryption
 * status, connection quality, who is speaking, the microphone being sent. The
 * call itself (VoiceRoom) has no visible UI; the voice panel, its bubble, the
 * channel list and the settings read this.
 *
 * Mute and deafen are the user's choices and outlive a call, like a headset's
 * switches.
 */
import { useSyncExternalStore } from 'react'
import { t } from '../i18n'
import type { E2eeStatus } from '../e2ee/session'

export type CallStatus = E2eeStatus | { state: 'ended'; reason: 'unsupported' }

export type CallState = {
  status: CallStatus | null
  /** The voice server is away and is being tried again (ADR 0186). */
  lost?: boolean
  /** Round trip of our audio and the share of incoming packets lost, recently. */
  rttMs?: number
  lossRate?: number
  /** Identities (user ids) speaking right now. */
  speaking: string[]
  /** The microphone being sent, for the level meter in the settings. */
  micTrack?: MediaStreamTrack
  micFailed: boolean
  /** The microphone went away during the call and there is no other (ADR 0194). */
  micLost?: boolean
  /** Strong noise suppression could not start; the browser's is used instead. */
  noiseFailed?: boolean
  /** Push-to-talk keys held. */
  talking: boolean
}

/**
 * `away`: the app muted the microphone after a while without a sign of the
 * user (ADR 0134); the others see it, until the user is back.
 */
export type Controls = { muted: boolean; deafened: boolean; away: boolean }

const IDLE: CallState = { status: null, speaking: [], micFailed: false, talking: false }

let state: CallState = IDLE
let controls: Controls = { muted: false, deafened: false, away: false }
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function reportCall(change: Partial<CallState>) {
  state = { ...state, ...change }
  notify()
}

/** The call ended: forget what it reported (the controls stay). */
export function resetCallState() {
  state = IDLE
  notify()
}

export function toggleMute() {
  // Unmuting also undeafens: you cannot talk without hearing.
  controls = controls.muted
    ? { muted: false, deafened: false, away: false }
    : { ...controls, muted: true, away: false }
  notify()
}

// Deafening also mutes; undeafening brings back the mute chosen before.
let mutedBeforeDeafen = false

export function toggleDeafen() {
  if (controls.deafened) {
    controls = { muted: mutedBeforeDeafen, deafened: false, away: false }
  } else {
    mutedBeforeDeafen = controls.muted
    controls = { muted: true, deafened: true, away: false }
  }
  notify()
}

/** Away (ADR 0134): the microphone goes off, and the others see why. */
export function goAway() {
  if (controls.muted) return
  controls = { ...controls, muted: true, away: true }
  notify()
}

/** A sign of the user: no longer away (the microphone stays off). */
export function backFromAway() {
  if (!controls.away) return
  controls = { ...controls, away: false }
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Calls `listener` when the mute or deafen switch changes (interaction sounds). */
export function onControlsChange(listener: (controls: Controls) => void) {
  let last = controls
  const l = () => {
    if (controls !== last) {
      last = controls
      listener(controls)
    }
  }
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Calls `listener` with the call's state whenever it changes (away, ADR 0134). */
export function subscribeCall(listener: (state: CallState) => void) {
  let last = state
  const l = () => {
    if (state !== last) {
      last = state
      listener(state)
    }
  }
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Calls `listener` once the microphone is open (or failed) in a call (interaction sounds). */
export function onMicReady(listener: () => void) {
  let ready = !!state.micTrack || state.micFailed
  const l = () => {
    const now = !!state.micTrack || state.micFailed
    if (now && !ready) listener()
    ready = now
  }
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Calls `listener` when the call's status changes (interaction sounds). */
export function onCallStatus(listener: (status: CallStatus | null) => void) {
  let last = state.status
  const l = () => {
    if (state.status !== last) {
      last = state.status
      listener(state.status)
    }
  }
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useCallState = () => useSyncExternalStore(subscribe, () => state)
export const useControls = () => useSyncExternalStore(subscribe, () => controls)
export const getControls = () => controls

/** Tests only. */
export function resetControlsForTests() {
  controls = { muted: false, deafened: false, away: false }
  mutedBeforeDeafen = false
  state = IDLE
}

/** "Good", "Fair" or "Poor" from the numbers WebRTC reports. */
export function connectionQuality(
  rttMs?: number,
  lossRate?: number,
): 'good' | 'fair' | 'poor' | undefined {
  if (rttMs === undefined && lossRate === undefined) return undefined
  if ((rttMs ?? 0) > 400 || (lossRate ?? 0) > 0.1) return 'poor'
  if ((rttMs ?? 0) > 150 || (lossRate ?? 0) > 0.03) return 'fair'
  return 'good'
}

/** Why a call ended, for the voice panel. */
// Getters: the words follow the language at the time they are shown.
export const CALL_ENDED: Record<string, string> = {
  get unsupported() {
    return t('voice.ended_unsupported')
  },
  get failed() {
    return t('voice.ended_failed')
  },
  get removed() {
    return t('voice.ended_removed')
  },
  get superseded() {
    return t('voice.ended_superseded')
  },
}
