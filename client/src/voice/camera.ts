// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * The camera in the call (ADR 0044): whether the user's camera is on, the
 * camera videos in the call (the user's own and others'), and whose video is
 * shown large over the main column. The call (VoiceRoom) opens the camera and
 * reports the videos; the voice panel and the call cards read this.
 */
import { useSyncExternalStore } from 'react'
import type { VideoTrack } from 'livekit-client'
import { stopWatching } from './screenShare'

export type CameraState = {
  on: boolean
  /** The camera is being opened or closed. */
  busy: boolean
  /** Why the camera could not start, until the next try. */
  problem: string | null
  /** The identity (user id) whose video is shown large, if any. */
  focused: string | null
}

const IDLE: CameraState = { on: false, busy: false, problem: null, focused: null }

let state = IDLE
let handler: ((on: boolean) => Promise<void>) | undefined
// Identity → camera video, only those with a video now (not muted).
let videos: Record<string, VideoTrack> = {}
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function set(change: Partial<CameraState>) {
  state = { ...state, ...change }
  notify()
}

/** The call says how to turn the camera on and off (or that it cannot any more). */
export function setCameraHandler(h: ((on: boolean) => Promise<void>) | undefined) {
  handler = h
}

/** Turns the camera on or off. A refused permission is said as such. */
export async function toggleCamera() {
  if (!handler || state.busy) return
  set({ problem: null, busy: true })
  try {
    await handler(!state.on)
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    set({
      problem:
        name === 'NotAllowedError'
          ? t('voice.theCameraIsNotAllowed')
          : name === 'NotReadableError'
            ? t('voice.theCameraIsInUse')
            : name === 'BlurError'
              ? t('voice.theBlurCouldNotStartOff')
              : t('voice.theCameraCouldNotBe'),
    })
  } finally {
    set({ busy: false })
  }
}

/** The call reports what LiveKit publishes. */
export const reportCamera = (on: boolean) => set({ on })

/** The call opens the camera anew (another one, or its background blurred or not). */
export const reportCameraBusy = (busy: boolean) => set({ busy })

/** The call reports the camera videos in it (the user's own included). */
export function reportCameraVideos(next: Record<string, VideoTrack>) {
  const same =
    Object.keys(next).length === Object.keys(videos).length &&
    Object.entries(next).every(([id, t]) => videos[id] === t)
  if (same) return
  videos = next
  // The large video's camera went off: back to the chat.
  if (state.focused && !videos[state.focused]) state = { ...state, focused: null }
  notify()
}

/** Shows someone's video large; a watched screen gives way to it. */
export function focusCamera(identity: string) {
  stopWatching()
  set({ focused: identity })
}

export const unfocusCamera = () => set({ focused: null })

/** The call's camera part went away: off, nothing to show. */
export function endCamera() {
  handler = undefined
  videos = {}
  set({ on: false, busy: false, problem: null, focused: null })
}

/** Tests: everything back to the start. */
export function resetCamera() {
  handler = undefined
  videos = {}
  state = IDLE
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useCamera = () => useSyncExternalStore(subscribe, () => state)
export const useCameraVideos = () => useSyncExternalStore(subscribe, () => videos)
