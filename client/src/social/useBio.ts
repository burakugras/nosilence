// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useSyncExternalStore } from 'react'
import { fetchBio } from '../api/profile'
import { bioOf, rememberBio, watchBios } from './bios'

/**
 * What someone says about themselves (ADR 0160), asked for each time their
 * card opens; null while there is nothing (or nothing known yet).
 */
export function useBio(id: string): string | null {
  useEffect(() => {
    // Not reachable, or not to be seen: the card goes without.
    fetchBio(id).then(
      (bio) => rememberBio(id, bio),
      () => {},
    )
  }, [id])
  return useSyncExternalStore(watchBios, () => bioOf(id))
}
