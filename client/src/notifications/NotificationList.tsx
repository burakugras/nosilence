// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { listRecentNotifications, type RecentNotification } from '../api/notificationSettings'
import { channelPlace } from '../communities/channelName'
import { openText } from '../keys/sealedMessages'
import { plainText } from '../communities/format'

/** The bell's list, each line's text opened on the device (ADR 0030). */
async function openedNotifications(communityId: string): Promise<RecentNotification[]> {
  const list = await listRecentNotifications(communityId)
  return Promise.all(
    list.map(async (n) => ({
      ...n,
      text:
        (await openText({ kind: 'community', id: communityId }, n.channel_id, n).catch(
          () => null,
        )) ?? '',
    })),
  )
}
import { navigate } from '../router'
import { threadLink } from '../communities/threads'
import { Avatar } from '../ui/Avatar'
import { Popover } from '../ui/Popover'
import { formatDay, formatTime } from '../ui/dates'

/** How long the list may take before the bell opens without it. */
const OPEN_WITHIN_MS = 300

const time = (iso: string) => {
  const d = new Date(iso)
  return d.toDateString() === new Date().toDateString() ? formatTime(d) : formatDay(d)
}

/**
 * The bell next to a community's name (Burak's choice, ADR 0019): the last ten
 * messages that notify the user at their levels, one line each, unread ones in
 * bold. Clicking one opens its channel.
 */
export function NotificationList({
  communityId,
  communityName,
  anchor,
  onClose,
  load = openedNotifications,
}: {
  communityId: string
  communityName: string
  anchor: HTMLElement
  onClose: () => void
  load?: typeof listRecentNotifications
}) {
  const [items, setItems] = useState<RecentNotification[] | null>()
  // Opens with its list (usually a moment), not small and then growing; only
  // a slow answer opens it first, at a fixed height (Burak: no sudden growth).
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), OPEN_WITHIN_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    let live = true
    load(communityId)
      .then((list) => live && setItems(list))
      .catch(() => live && setItems(null))
    return () => {
      live = false
    }
  }, [communityId, load])

  if (items === undefined && !slow) return null

  return (
    <Popover
      anchor={anchor}
      label={`Notifications in ${communityName}`}
      className="notification-list"
      onClose={onClose}
    >
      <p className="popover-title">Notifications</p>
      {items === undefined ? (
        <p className="muted loading" role="status">
          Loading…
        </p>
      ) : items === null ? (
        <p className="muted" role="alert">
          Could not load the notifications.
        </p>
      ) : items.length === 0 ? (
        <p className="muted">Nothing yet. New messages that notify you show up here.</p>
      ) : (
        <ul className="plain-list">
          {items.map((n) => (
            <li key={n.message_id}>
              <button
                type="button"
                className={n.unread ? 'notification-row unread' : 'notification-row'}
                title={`${n.author.display_name} in ${channelPlace(n.channel_name, n.channel_kind)}: ${plainText(n.text ?? '')}`}
                onClick={() => {
                  onClose()
                  navigate(
                    `/c/${communityId}/${n.channel_id}` + threadLink(n.message_id, n.thread_id),
                  )
                }}
              >
                <Avatar
                  id={n.author.id}
                  name={n.author.display_name}
                  avatar={n.author.avatar}
                  size="small"
                />
                <span className="line">
                  <strong>{n.author.display_name}</strong>
                  <span className="where"> · {channelPlace(n.channel_name, n.channel_kind)}</span>
                  <span className="what">
                    : {(plainText(n.text ?? '') || 'Sent a file').replace(/\s+/g, ' ')}
                  </span>
                </span>
                {n.mentioned && (
                  <span className="mention-mark" aria-label="mentions you">
                    @
                  </span>
                )}
                <time dateTime={n.inserted_at}>{time(n.inserted_at)}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  )
}
