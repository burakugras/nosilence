// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Forwarding (ADR 0043): a copy of a message, sealed again for each place it
 * goes, with where it was first written. Its files (and its link card's
 * picture) are opened here and uploaded again, encrypted with new keys: a
 * file belongs to one message. Nothing in it mentions anyone.
 */
import { listPlaces } from '../api/places'
import { channelPlace } from '../communities/channelName'
import type { ForwardTarget } from './origin'
import { listConversations } from '../api/conversations'
import type { Forwarded, Message } from '../api/messages'
import { openWhileShown, uploadPrepared, type AttachmentMeta } from '../attachments/files'
import { channelApi, conversationMessages } from '../keys/sealedMessages'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'

/** Every channel and conversation the user may forward to. */
export async function loadTargets(currentUserId: string): Promise<ForwardTarget[]> {
  // One request for every channel: asking each community in turn is slow
  // for someone in many of them.
  const [places, conversations] = await Promise.all([
    listPlaces().catch(() => ({ communities: [], channels: [] })),
    conversationsNow() ?? listConversations(),
  ])
  const communities = new Map(places.communities.map((c) => [c.id, c]))
  const channels = places.channels.map((ch): ForwardTarget => ({
    picture: {
      id: ch.community_id,
      version: communities.get(ch.community_id)?.picture,
      color: communities.get(ch.community_id)?.color,
    },
    key: `channel:${ch.id}`,
    kind: 'channel',
    communityId: ch.community_id,
    channelId: ch.id,
    name: channelPlace(ch.name, ch.kind),
    group: communities.get(ch.community_id)?.name ?? '',
  }))
  const talks = conversations
    .filter((c) => c.can_write !== false)
    .map((c): ForwardTarget => {
      const other = c.kind === 'direct' ? c.members.find((m) => m.id !== currentUserId) : undefined
      return {
        picture: { id: other?.id ?? c.id, version: other?.avatar },
        key: `conversation:${c.id}`,
        kind: 'conversation',
        conversationId: c.id,
        name: conversationTitle(c, currentUserId),
        group: c.kind === 'direct' ? t('forward.directMessages') : t('forward.groups'),
      }
    })
  return [...talks, ...channels]
}

/** A file of a message, opened and stored again as a new encrypted file. */
async function copied(file: AttachmentMeta): Promise<AttachmentMeta> {
  const opened = openWhileShown(file)
  const blob = await (await fetch(await opened.link)).blob().finally(opened.release)
  return uploadPrepared({
    blob,
    name: file.name,
    type: file.type,
    ...(file.width ? { width: file.width, height: file.height } : {}),
    ...(file.peaks !== undefined ? { duration: file.duration, peaks: file.peaks } : {}),
  })
}

/** Sends a copy of `m` to `target`, and the note after it (as its own message). */
export async function forwardTo(
  target: ForwardTarget,
  m: Message,
  origin: Forwarded,
  note: string,
) {
  const [api, where] =
    target.kind === 'channel'
      ? [channelApi(target.communityId, target.channelId), target.channelId]
      : [conversationMessages(target.conversationId), target.conversationId]
  const attachments = await Promise.all((m.attachments ?? []).map(copied))
  let link = m.link
  if (link?.image) {
    const { image, ...card } = link
    link = await copied(image)
      .then((copy) => ({ ...card, image: copy }))
      .catch(() => card)
  }
  await api.send(where, m.text, {
    ...(attachments.length ? { attachments } : {}),
    ...(link ? { link } : {}),
    forwarded: origin,
  })
  if (note.trim()) await api.send(where, note.trim())
}
