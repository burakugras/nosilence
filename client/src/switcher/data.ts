// SPDX-License-Identifier: AGPL-3.0-only
import { listPlaces, type Places } from '../api/places'
import { listFriends, type Person } from '../api/social'

/**
 * What the quick switcher lists (ADR 0051), kept from the last load: it opens
 * full at once, and arrows pressed at once move (ADR 0136). Every opening
 * loads it again behind.
 */
let places: Places | undefined
let friends: Person[] | undefined

export const cachedPlaces = () => places
export const cachedFriends = () => friends

/** Loads both again; what fails keeps the last. */
export async function loadSwitcherData() {
  const [p, f] = await Promise.allSettled([listPlaces(), listFriends()])
  if (p.status === 'fulfilled') places = p.value
  if (f.status === 'fulfilled') friends = f.value.friends
  return { places, friends }
}

/** Signing out: nothing of the last account stays. */
export function forgetSwitcherData() {
  places = undefined
  friends = undefined
}
