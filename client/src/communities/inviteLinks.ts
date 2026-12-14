// SPDX-License-Identifier: AGPL-3.0-only
import { createInvite } from '../api/communities'

export type Made = { url: string; hours: number; maxUses: number | null; until: number }

/**
 * The link made for each community in this session: opening the dialog again
 * shows it instead of making another (the server keeps only a fingerprint, so
 * a link cannot be shown twice from there).
 */
const made = new Map<string, Made>()

/** Forgets the links made in this session (tests). */
export const forgetMadeInvites = () => made.clear()

export const DEFAULT_HOURS = 168
export const DEFAULT_USES = 5

/** A link kept from this session, while it lasts. */
export const keptFor = (communityId: string) => {
  const kept = made.get(communityId)
  return kept && kept.until > Date.now() ? kept : undefined
}

export async function makeLink(communityId: string, hours: number, maxUses: number | null) {
  const { url } = await createInvite(communityId, { expires_in_hours: hours, max_uses: maxUses })
  const next = { url, hours, maxUses, until: Date.now() + hours * 3_600_000 }
  made.set(communityId, next)
  return next
}
