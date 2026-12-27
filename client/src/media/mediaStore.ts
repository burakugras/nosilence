// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The media gallery (ADR 0162): whether it is open, and the channel or
 * conversation on screen, whose files it shows. Going to another one shows
 * that one's; where there are no messages it waits.
 */
import { useSyncExternalStore } from 'react'
import type { FilesPage } from '../api/messages'
import type { CommunityLive } from '../gateway/useCommunityLive'

export type MediaPlace = Pick<CommunityLive, 'generation' | 'subscribe'> & {
  id: string
  title: string
  /** Its page in the app: `?m=` and a message's id go to that message. */
  page: string
  files: (id: string, before?: number) => Promise<FilesPage>
}

let open = false
let place: MediaPlace | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function setMediaOpen(next: boolean) {
  if (open === next) return
  open = next
  notify()
}

/** What is on screen; returns what takes it back (unless another came since). */
export function setMediaPlace(next: MediaPlace) {
  place = next
  notify()
  return () => {
    if (place !== next) return
    place = undefined
    notify()
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The place the open gallery shows, or nothing when it does not show. */
export const useMediaPlace = () => useSyncExternalStore(subscribe, () => (open ? place : undefined))
export const useMediaShown = () => useMediaPlace() !== undefined
