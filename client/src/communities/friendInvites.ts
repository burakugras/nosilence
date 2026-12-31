// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting a friend from the invite window (ADR 0199): a link of their own,
 * good for one use, goes to them as a direct message. The message is sealed
 * like any other, so the server does not learn whom a link was made for.
 */
import { useSyncExternalStore } from 'react'
import { createInvite, listInvites, revokeInvite } from '../api/communities'
import { openDirect } from '../api/conversations'
import { isRefusal } from '../api/http'
import { stillKept } from '../data/memoryCache'
import { t } from '../i18n'
import { conversationMessages } from '../keys/sealedMessages'
import { DEFAULT_HOURS } from './inviteLinks'

export type Invited = 'sending' | 'sent'

type Entry = {
  state?: Invited
  /** The invite made for them, and the message's number: a retry uses both again. */
  invite?: { id: string; url: string; messageId: string; at: number }
  /** False once the user signed out or left the community. */
  valid: () => boolean
}

/** An invite whose message may not have gone is tried again this long; later, a new one. */
const RETRY_MS = 10 * 60_000

let entries: ReadonlyMap<string, Entry> = new Map()
const listeners = new Set<() => void>()
const keyOf = (communityId: string, friendId: string) => `${communityId}/${friendId}`

function put(key: string, entry?: Entry) {
  const next = new Map(entries)
  if (entry) next.set(key, entry)
  else next.delete(key)
  entries = next
  listeners.forEach((l) => l())
}

const entryOf = (key: string) => {
  const entry = entries.get(key)
  return entry?.valid() ? entry : undefined
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Whether a friend was invited to a community in this session. */
export function useInvited(communityId: string): (friendId: string) => Invited | undefined {
  useSyncExternalStore(subscribe, () => entries)
  return (friendId) => entryOf(keyOf(communityId, friendId))?.state
}

/** Sends `friendId` an invite. Pressed again while one is on its way, it does nothing. */
export async function inviteFriend(community: { id: string; name: string }, friendId: string) {
  const key = keyOf(community.id, friendId)
  const before = entryOf(key)
  if (before?.state) return
  const valid = before?.valid ?? stillKept(community.id)
  let invite = before?.invite
  if (invite && Date.now() - invite.at > RETRY_MS) invite = undefined
  put(key, { state: 'sending', invite, valid })
  try {
    // First, whether they can be written to: else no invite is made.
    const conversation = await openDirect(friendId)
    if (!invite) {
      const made = await createInvite(community.id, {
        expires_in_hours: DEFAULT_HOURS,
        max_uses: 1,
      })
      invite = {
        id: made.invite.id,
        url: made.url,
        messageId: crypto.randomUUID(),
        at: Date.now(),
      }
    }
    await conversationMessages(conversation).send(
      conversation,
      t('communities.inviteMessage', { name: community.name, url: invite.url }),
      { id: invite.messageId },
    )
    put(key, { state: 'sent', invite, valid })
  } catch (e) {
    // Refused, the message did not go: its link must not stay open for nobody.
    if (invite && isRefusal(e)) {
      void revokeInvite(invite.id).catch(() => undefined)
      invite = undefined
    }
    put(key, invite && { invite, valid })
    throw e
  }
}

/** Those whose invite was used, revoked or is over can be invited again. */
export async function refreshInvited(communityId: string) {
  const sent = [...entries].filter(
    ([key, e]) => key.startsWith(`${communityId}/`) && e.state === 'sent',
  )
  if (sent.length === 0) return
  const active = new Set((await listInvites(communityId)).map((i) => i.id))
  for (const [key, e] of sent) if (!e.invite || !active.has(e.invite.id)) put(key)
}

/** Tests only. */
export const forgetInvitedForTests = () => {
  entries = new Map()
}
