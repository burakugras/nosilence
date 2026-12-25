// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Mentions in places that show a message as plain text (Catch up, the inbox,
 * search results) are written with the person's display name, as the message
 * itself shows them (ADR 0068, ADR 0140).
 */
import { listMembers } from '../api/communities'
import { conversationsNow } from '../social/conversationsStore'
import { namesForMentions } from './mentions'

/** Where a message is: a community's channel or a conversation. */
export type MentionPlace = { communityId: string } | { conversationId: string }

type Person = { username?: string | null; display_name: string }

/** Who can be mentioned in `place`. */
export async function mentionable(place: MentionPlace): Promise<Person[]> {
  if ('conversationId' in place)
    return conversationsNow()?.find((c) => c.id === place.conversationId)?.members ?? []
  return listMembers(place.communityId).catch(() => [])
}

/**
 * Names mentions for one list of messages: each place's people are asked for
 * once, however many of its messages the list holds. A message with no
 * mentions is left as it is, without asking.
 */
export function mentionNamer(people = mentionable) {
  const asked = new Map<string, Promise<Person[]>>()
  return async (place: MentionPlace, text: string, mentions?: unknown[]) => {
    if (!mentions?.length || !text) return text
    const key = 'conversationId' in place ? `v:${place.conversationId}` : `c:${place.communityId}`
    let them = asked.get(key)
    if (!them) {
      them = people(place)
      asked.set(key, them)
    }
    return namesForMentions(text, await them)
  }
}
