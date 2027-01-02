// SPDX-License-Identifier: AGPL-3.0-only
import { useUserEvents } from '../gateway/userLive'

/**
 * Loads a moderators' list (bans, log, invites, webhooks, reports) again when
 * another moderator, or another of the user's devices, changed something in it
 * (ADR 0215).
 */
export function useModerationChanges(communityId: string, load: () => void) {
  useUserEvents((event, payload) => {
    const here = (payload as { community_id?: string } | undefined)?.community_id === communityId
    if (event === 'joined') load()
    else if (here && (event === 'moderation_changed' || event === 'reports_changed')) load()
  })
}
