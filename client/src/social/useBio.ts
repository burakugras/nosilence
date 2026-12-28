// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useSyncExternalStore } from 'react'
import { fetchAbout } from '../api/profile'
import { bioOf, rememberBio, rememberShared, sharedWith, watchBios } from './bios'

/**
 * What someone says about themselves (ADR 0160), asked for each time their
 * card opens; null while there is nothing (or nothing known yet).
 */
export function useBio(id: string): string | null {
  useEffect(() => {
    // Not reachable, or not to be seen: the card goes without.
    fetchAbout(id).then(
      ({ bio, communities }) => {
        rememberBio(id, bio)
        rememberShared(id, communities)
      },
      () => {},
    )
  }, [id])
  return useSyncExternalStore(watchBios, () => bioOf(id))
}

/** The ids of the communities shared with someone; `useBio` asks for them. */
export const useShared = (id: string) => useSyncExternalStore(watchBios, () => sharedWith(id))
