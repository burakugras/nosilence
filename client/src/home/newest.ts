// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate } from '../data/clock'
import { mentionable } from '../communities/mentionNames'
import { namesForMentions } from '../communities/mentions'
import { currentLanguage, t } from '../i18n'
import { channelApi, conversationMessages } from '../keys/sealedMessages'
import { formatDay, formatTime } from '../ui/dates'
import { callLineText } from '../voice/callDuration'
import type { Source } from './catchUpGroups'

/** `call`: the newest is a call's line (ADR 0110), not a message to answer. */
export type Preview = {
  id: string
  who: string
  text: string
  /** The app's own words for it ("Sent a file"), not the writer's. */
  told?: boolean
  /** When it was sent. */
  at: string
  call?: 'answered' | 'missed' | 'declined'
}

/** A place's newest message, none yet, or not to be had now. */
export type Newest = Preview | null | 'failed'

/** The words after the sender's name: what the app says itself goes on in a small letter. */
export const afterName = (p: Preview) =>
  p.told ? p.text.charAt(0).toLocaleLowerCase(currentLanguage()) + p.text.slice(1) : p.text

/** The time today, else the day. */
export const sent = (at: string) =>
  new Date(at).toDateString() === serverDate().toDateString() ? formatTime(at) : formatDay(at)

export const apiFor = (s: Source) =>
  s.kind === 'channel'
    ? { api: channelApi(s.communityId, s.channelId), where: s.channelId }
    : { api: conversationMessages(s.conversationId), where: s.conversationId }

/** The newest message of a place, opened here. */
export async function newest(source: Source, currentUserId: string): Promise<Preview | null> {
  const { api, where } = apiFor(source)
  const page = await api.list(where)
  const m = page.messages[page.messages.length - 1]
  if (!m) return null
  if (m.call)
    return {
      id: m.id,
      who: '',
      text: callLineText(m, currentUserId),
      at: m.inserted_at,
      call: m.call.declined ? 'declined' : m.call.missed ? 'missed' : 'answered',
    }
  const files = m.attachments?.length ?? 0
  const told =
    m.locked || m.text.trim()
      ? undefined
      : m.sticker
        ? t('home.sentASticker')
        : files > 0
          ? t('home.sentFiles', { count: files })
          : undefined
  const text = m.locked ? t('home.anEncryptedMessageItsKey') : told || m.text.trim() || '…'
  return {
    id: m.id,
    at: m.inserted_at,
    ...(told ? { told: true } : {}),
    who: m.webhook?.name ?? m.author?.display_name ?? t('home.deletedUser'),
    text: (m.mentions?.length ? namesForMentions(text, await mentionable(source)) : text).slice(
      0,
      160,
    ),
  }
}
