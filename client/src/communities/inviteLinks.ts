// SPDX-License-Identifier: AGPL-3.0-only
import { createInvite, listInvites } from '../api/communities'
import { stillKept } from '../data/memoryCache'

export type Made = { id: string; url: string; hours: number; maxUses: number | null; until: number }

/**
 * The link made for each community in this session: opening the dialog again
 * shows it instead of making another (the server keeps only a fingerprint, so
 * a link cannot be shown twice from there). Signing out or leaving the
 * community ends it (`valid`).
 */
const made = new Map<string, Made & { valid: () => boolean }>()

/** Forgets the links made in this session (tests). */
export const forgetMadeInvites = () => {
  made.clear()
  asked.clear()
}

export const DEFAULT_HOURS = 168
export const DEFAULT_USES = 5

/** A link kept from this session, while its time lasts. */
const keptFor = (communityId: string) => {
  const kept = made.get(communityId)
  return kept && kept.valid() && kept.until > Date.now() ? kept : undefined
}

// One at a time for each community: two askers get the same link.
const asked = new Map<string, Promise<Made>>()

/**
 * The link to show: the one made earlier in this session, else a new one.
 * The kept one may have been revoked or used up since (ADR 0179), so the
 * server is asked whether it still works.
 */
export function readyLink(communityId: string): Promise<Made> {
  const going = asked.get(communityId)
  if (going) return going
  const link = (async () => {
    const kept = keptFor(communityId)
    if (kept && (await listInvites(communityId)).some((i) => i.id === kept.id)) return kept
    return makeLink(communityId, DEFAULT_HOURS, DEFAULT_USES)
  })().finally(() => asked.delete(communityId))
  asked.set(communityId, link)
  return link
}

export async function makeLink(communityId: string, hours: number, maxUses: number | null) {
  const valid = stillKept(communityId)
  const { invite, url } = await createInvite(communityId, {
    expires_in_hours: hours,
    max_uses: maxUses,
  })
  const next = { id: invite.id, url, hours, maxUses, until: Date.now() + hours * 3_600_000 }
  made.set(communityId, { ...next, valid })
  return next
}
