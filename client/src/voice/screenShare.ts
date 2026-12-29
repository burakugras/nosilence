// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Screen sharing in the call (ADR 0026): whether the user shares, whose
 * screen they watch, and where the stream is shown. The call (VoiceRoom)
 * does the sharing; the voice panel, the channel list and the page read this.
 */
import { useSyncExternalStore } from 'react'
import type { OnlineMember } from '../gateway/types'
import { getVoiceSettings, updateVoiceSettings, type ShareQuality } from './settings'

export type ScreenShareState = {
  sharing: boolean
  /** The share sends its sound too (ADR 0126). */
  sound: boolean
  /** The identity (user id) of the person being watched. */
  watching: string | null
  /** Why sharing could not start, until the next try. */
  problem: string | null
}

const IDLE: ScreenShareState = { sharing: false, sound: false, watching: null, problem: null }

let state = IDLE
let handler: ((on: boolean) => Promise<void>) | undefined
let qualityHandler: ((q: ShareQuality) => Promise<void>) | undefined
let slot: HTMLElement | null = null
let kind: StagePlace = 'large'
// The people in the user's voice channel, from the community's presence.
let callPeople: OnlineMember[] = []
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function set(change: Partial<ScreenShareState>) {
  state = { ...state, ...change }
  notify()
}

/** The call says how to start and stop sharing (or that it cannot any more). */
export function setScreenShareHandler(h: ((on: boolean) => Promise<void>) | undefined) {
  handler = h
}

/** The call says how to change a running share's quality. */
export function setQualityHandler(h: ((q: ShareQuality) => Promise<void>) | undefined) {
  qualityHandler = h
}

/**
 * A new quality for the running share, at once and without stopping it (the
 * capture and the encoder are adjusted); kept for the next share as well.
 */
export async function changeQuality(q: ShareQuality) {
  updateVoiceSettings({ shareQuality: q })
  if (!state.sharing || !qualityHandler) return
  try {
    await qualityHandler(q)
  } catch {
    set({ problem: t('voice.theQualityCouldNotBe') })
  }
}

/** The quality the user shares at (or will share at next). */
export const shareQuality = () => getVoiceSettings().shareQuality

/** Starts or stops sharing. Cancelling the browser's picker is not a problem. */
export async function toggleScreenShare() {
  if (!handler) return
  set({ problem: null })
  try {
    await handler(!state.sharing)
  } catch (e) {
    const cancelled = e instanceof Error && e.name === 'NotAllowedError'
    if (!cancelled) set({ problem: t('voice.theScreenCouldNotBe') })
  }
}

/** The call reports what LiveKit publishes (also a stop from the browser's own bar). */
export const reportSharing = (sharing: boolean) =>
  set(sharing ? { sharing } : { sharing, sound: false })

/** The call reports whether the share's sound is published. */
export const reportSharingSound = (sound: boolean) => set({ sound })

export const watchScreen = (identity: string) => set({ watching: identity })
export const stopWatching = () => set({ watching: null })

/**
 * The call's sharing part went away: no handler, not sharing. What is being
 * watched is cleared when a call starts or ends (voice/call.ts), not here:
 * React may take the call's effects down and up again while it runs.
 */
export function endScreenShare() {
  handler = undefined
  qualityHandler = undefined
  set({ sharing: false, sound: false, problem: null })
}

/** Tests: everything back to the start. */
export function resetScreenShare() {
  handler = undefined
  callPeople = []
  state = IDLE
  notify()
}

/** The call holder reports who is in the user's voice channel. */
export function reportCallPeople(people: OnlineMember[]) {
  callPeople = people
  notify()
}

/** Who watches `id`'s screen. */
export const viewersOf = (people: OnlineMember[], id: string) =>
  people.filter((p) => p.id !== id && p.watching === id)

/**
 * Places for the stream: the call's own page has one under its header (ADR
 * 0103); the small window in a corner takes over on every other (ADR 0163).
 * A window outside the app goes before both while it is open (ADR 0166).
 */
export type StagePlace = 'large' | 'small' | 'outside'
const slots: { el: HTMLElement; kind: StagePlace }[] = []

function pickSlot() {
  const next =
    slots.findLast((s) => s.kind === 'outside') ??
    slots.findLast((s) => s.kind === 'large') ??
    slots.at(-1)
  if (slot === (next?.el ?? null)) return
  slot = next?.el ?? null
  kind = next?.kind ?? 'large'
  notify()
}

/** Adds a place for the stream; returns what takes it away again. */
export function addStreamSlot(el: HTMLElement, kind: StagePlace = 'large') {
  const entry = { el, kind }
  slots.push(entry)
  pickSlot()
  return () => {
    const i = slots.indexOf(entry)
    if (i >= 0) slots.splice(i, 1)
    pickSlot()
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useScreenShare = () => useSyncExternalStore(subscribe, () => state)
export const getScreenShare = () => state
export const useStreamSlot = () => useSyncExternalStore(subscribe, () => slot)
export const useStagePlace = () => useSyncExternalStore(subscribe, () => kind)
/** Whether that place is a small one, to look at only (ADR 0163, 0166). */
export const useStageFloating = () => useStagePlace() !== 'large'
export const useCallPeople = () => useSyncExternalStore(subscribe, () => callPeople)
