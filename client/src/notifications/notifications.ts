// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Notifications for new messages: on the desktop (ADR 0014) and in the browser
 * (ADR 0018). Shown only while the app is in the background, never for the
 * user's own messages, and as the levels set for a community, a channel or a
 * conversation allow; do not disturb silences all of them. By default the
 * notification names the author and channel but not the text: Windows keeps
 * notifications in its history, where anyone at the screen can read them.
 */
import { filteredWord, loadWordFilter } from '../automod/wordFilter'
import type { EventStartedNotice } from '../api/events'
import type { ReminderDue } from '../api/reminders'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'
import { channelPlace } from '../communities/channelName'
import { openNoticeText } from '../keys/sealedMessages'
import { myStatusChoice } from '../presence/myProfile'
import { useSyncExternalStore } from 'react'
import { plainText } from '../communities/format'
import type { MessageNotice } from '../gateway/types'
import { onUserEvent } from '../gateway/userLive'
import { navigate } from '../router'
import { threadLink } from '../communities/threads'
import { showNotification } from '../platform'
import { channelLevel, conversationLevel, notifies } from './levels'
import { isBlocked } from '../social/friendsStore'
import { openCommunitySettings } from '../settings/settingsDialog'

export type NotificationSettings = {
  enabled: boolean
  /** Include the message text. */
  preview: boolean
}

const DEFAULTS: NotificationSettings = { enabled: true, preview: false }
const STORAGE_KEY = 'nosilence.notifications'
const MAX_PREVIEW = 120

let current: NotificationSettings | undefined
const listeners = new Set<() => void>()

function read(): NotificationSettings {
  try {
    const raw = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as Partial<NotificationSettings> | null
    return {
      enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULTS.enabled,
      preview: raw?.preview === true,
    }
  } catch {
    return DEFAULTS
  }
}

export function getNotificationSettings() {
  current ??= read()
  return current
}

export function updateNotificationSettings(change: Partial<NotificationSettings>) {
  current = { ...getNotificationSettings(), ...change }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Storage refused: the choice still applies until the app restarts.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useNotificationSettings = () =>
  useSyncExternalStore(subscribe, getNotificationSettings)

/** What the notification says, or null when none should be shown. */
export function noticeToNotification(
  notice: MessageNotice,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (!settings.enabled || appFocused) return null
  const title = t('notifications.in', {
    authorName: notice.author_name,
    value: channelPlace(notice.channel_name, notice.channel_kind),
  })
  if (!settings.preview) return { title, body: notice.community_name }
  // A message that is only files (ADR 0027) still says something.
  const text =
    plainText(notice.text ?? '')
      .replace(/\s+/g, ' ')
      .trim() || t('notifications.sentAFile')
  return {
    title,
    body: text.length > MAX_PREVIEW ? `${text.slice(0, MAX_PREVIEW - 1)}…` : text,
  }
}

/** A direct or group message, as the user's topic delivers it. */
type DirectMessage = {
  conversation_id: string
  /** Opened on the device from `ciphertext` (ADR 0031). */
  text: string
  ciphertext?: string
  key_version?: number
  author: { id: string; display_name: string } | null
  mentions?: string[]
  /** A call's line (ADR 0110). */
  call?: { duration_s: number; missed: boolean; declined?: boolean } | null
}

/**
 * A missed call (ADR 0110), like a direct message's notice; nothing for one
 * that was answered, or that the user declined (ADR 0130).
 */
export function missedCallNotification(
  message: DirectMessage,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (
    !settings.enabled ||
    appFocused ||
    !message.call?.missed ||
    message.call.declined ||
    !message.author
  )
    return null
  return {
    title: t('voice.missedCall'),
    body: t('voice.missedCallFrom', { name: message.author.display_name }),
  }
}

/** A direct message notice: the author, and the text only if the user asked for it. */
export function directMessageNotification(
  message: DirectMessage,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (!settings.enabled || appFocused || !message.author) return null
  const title = t('notifications.sentYouAMessage', { displayName: message.author.display_name })
  if (!settings.preview) return { title, body: t('notifications.directMessage') }
  const text = plainText(message.text).replace(/\s+/g, ' ').trim() || t('notifications.sentAFile')
  return { title, body: text.length > MAX_PREVIEW ? `${text.slice(0, MAX_PREVIEW - 1)}…` : text }
}

/** Who sent the user a friend request (the server's `friend_requested`). */
export type FriendRequestNotice = {
  from: { id: string; display_name: string; username: string | null }
}

/** A friend request notice, like a direct message's: not while the app is in front. */
export function friendRequestNotification(
  notice: FriendRequestNotice,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (!settings.enabled || appFocused) return null
  const { display_name, username } = notice.from
  return {
    title: t('notifications.sentYouAFriendRequest', { displayName: display_name }),
    body: username ? `@${username}` : t('notifications.friendRequest'),
  }
}

/**
 * Signed in: notify about others' messages in communities and conversations
 * (the user's topic, opened by the app). Returns a stop function.
 */
export function startMessageNotifications(
  userId: string,
  doNotDisturb: () => boolean = () => myStatusChoice() === 'dnd',
  show: typeof showNotification = showNotification,
): () => void {
  return onUserEvent((event, payload) => {
    // Do not disturb (ADR 0017) silences every notification.
    if (doNotDisturb()) return
    const focused = document.hasFocus() && !document.hidden
    const settings = getNotificationSettings()
    if (event === 'notify') {
      const notice = payload as MessageNotice
      const level = channelLevel(notice.community_id, notice.channel_id)
      // A thread's reply reaches only its followers: the server chose (ADR 0040).
      if (!notice.thread_id && !notifies(level, !!notice.mentioned)) return
      // The text arrives sealed (ADR 0030): opened here, on the device.
      // The word filter (ADR 0053) hides a listed word here too.
      void Promise.all([
        openNoticeText(
          { kind: 'community', id: notice.community_id },
          notice.channel_id,
          notice,
          notice.author_id ? { id: notice.author_id } : null,
        ),
        loadWordFilter(notice.community_id),
      ])
        .then(([text]) => text)
        .catch(() => null)
        .then((text) => {
          const filtered = !!text && !!filteredWord(notice.community_id, text)
          const shown = noticeToNotification(
            { ...notice, text: filtered ? t('notifications.hiddenByTheWordFilter') : (text ?? '') },
            settings,
            focused,
          )
          if (shown)
            return show(shown.title, shown.body, () =>
              navigate(
                `/c/${notice.community_id}/${notice.channel_id}` +
                  threadLink(notice.message_id, notice.thread_id),
              ),
            )
        })
        .catch(() => undefined)
    }
    if (event === 'dm_created') {
      const message = payload as DirectMessage
      if (message.author?.id === userId) return
      // A call's line (ADR 0110): the ring already spoke; only a missed one tells.
      if (message.call) {
        const shown = missedCallNotification(message, settings, focused)
        const where = message.conversation_id
        if (shown) void show(shown.title, shown.body, () => navigate(`/messages/${where}`))
        return
      }
      const level = conversationLevel(message.conversation_id)
      if (!notifies(level, (message.mentions ?? []).includes(userId))) return
      // Sealed (ADR 0031): opened here, on the device.
      const where = message.conversation_id
      void openNoticeText({ kind: 'conversation', id: where }, where, message, message.author)
        .catch(() => null)
        .then((text) => {
          const shown = directMessageNotification(
            { ...message, text: text ?? '' },
            settings,
            focused,
          )
          if (shown) return show(shown.title, shown.body, () => navigate(`/messages/${where}`))
        })
        .catch(() => undefined)
    }
    if (event === 'event_started') {
      const notice = payload as EventStartedNotice
      const shown = eventNotification(notice, settings, focused)
      if (shown)
        void show(shown.title, shown.body, () =>
          navigate(
            notice.channel_id
              ? `/c/${notice.community_id}/${notice.channel_id}`
              : `/c/${notice.community_id}`,
          ),
        )
    }
    if (event === 'reports_changed' || event === 'report_reviewed') {
      const shown = reportNotification(event, payload as ReportNotice, settings, focused)
      const notice = payload as ReportNotice
      if (shown)
        void show(shown.title, shown.body, () =>
          event === 'reports_changed'
            ? openCommunitySettings(notice.community_id, 'reports')
            : navigate(`/c/${notice.community_id}`),
        )
    }
    if (event === 'reminder_due') {
      const due = payload as ReminderDue
      const shown = reminderNotification(due, settings, userId)
      if (shown) void show(shown.title, shown.body, () => navigate(reminderLink(due)))
    }
    if (event === 'friend_requested') {
      const notice = payload as FriendRequestNotice
      if (isBlocked(notice.from.id)) return
      const shown = friendRequestNotification(notice, settings, focused)
      if (shown) void show(shown.title, shown.body, () => navigate('/'))
    }
  })
}

/**
 * A reminder the user set is due (ADR 0120): what it is about stays sealed,
 * so it says where (the text only in the app). Even with the app in front:
 * the user asked for it at this time.
 */
export function reminderNotification(
  due: ReminderDue,
  settings: NotificationSettings,
  userId: string,
): { title: string; body: string } | null {
  if (!settings.enabled) return null
  if (due.kind === 'channel')
    return {
      title: t('reminders.reminder'),
      body:
        due.channel_name && due.community_name
          ? t('reminders.inChannel', {
              channel: channelPlace(due.channel_name, due.channel_kind ?? 'text'),
              community: due.community_name,
            })
          : t('reminders.inConversation'),
    }
  const c = conversationsNow()?.find((x) => x.id === due.conversation_id)
  return {
    title: t('reminders.reminder'),
    body: c ? conversationTitle(c, userId) : t('reminders.inConversation'),
  }
}

/** Where a due reminder's message is: opened there, marked. */
export function reminderLink(due: ReminderDue) {
  if (due.kind === 'conversation') return `/messages/${due.conversation_id}?m=${due.id}`
  return (
    `/c/${due.community_id}/${due.channel_id}?m=${due.id}` +
    (due.thread_id ? `&t=${due.thread_id}` : '')
  )
}

/**
 * An event the user is interested in started (ADR 0045). Like a message's,
 * not while the app is in front: the channel column shows it then.
 */
export function eventNotification(
  notice: EventStartedNotice,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (!settings.enabled || appFocused) return null
  return {
    title: t('notifications.isStarting', { title: notice.title }),
    body: t('notifications.eventIn', { communityName: notice.community_name }),
  }
}

export type ReportNotice = {
  community_id: string
  community_name: string
  open?: number
  new?: boolean
}

/**
 * Reports (ADR 0053): a moderator hears of a new one while away (the badge
 * by the community's name shows it otherwise); a reporter hears that theirs
 * was reviewed, even in front, as nothing else on screen says so.
 */
export function reportNotification(
  event: 'reports_changed' | 'report_reviewed',
  notice: ReportNotice,
  settings: NotificationSettings,
  appFocused: boolean,
): { title: string; body: string } | null {
  if (!settings.enabled) return null
  if (event === 'report_reviewed')
    return {
      title: t('notifications.yourReportWasReviewed'),
      body: t('notifications.theModeratorsOfLookedAt', { communityName: notice.community_name }),
    }
  if (!notice.new || appFocused) return null
  return {
    title: t('notifications.newReportIn', { communityName: notice.community_name }),
    body:
      notice.open && notice.open > 1
        ? t('notifications.reportsWaiting', { count: notice.open })
        : t('notifications.aMemberReportedSomethingTo'),
  }
}

/** Tests only. */
export function resetNotificationSettingsForTests() {
  current = undefined
}
