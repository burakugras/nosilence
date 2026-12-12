// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { asMessage } from '../api/conversations'
import { listInbox, setInboxGroupChats, type InboxFilter, type InboxItem } from '../api/inbox'
import type { Message } from '../api/messages'
import { channelPlace } from '../communities/channelName'
import { plainText } from '../communities/format'
import { when } from '../communities/when'
import { openMessage } from '../keys/sealedMessages'
import { navigate } from '../router'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { EmptyState } from '../ui/EmptyState'
import { setInboxOpen, useInboxVersion } from './inboxStore'

type Shown = { item: InboxItem; message: Message }

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'replies', label: 'Replies' },
]

const WHY: Record<InboxItem['kind'], string> = {
  mention: 'Mentioned you',
  reply: 'Replied to you',
  everyone: 'Everyone',
}

/** An item's message opened on the device (ADR 0030). */
const opened = (item: InboxItem): Promise<Message> =>
  item.place === 'channel'
    ? openMessage({ kind: 'community', id: item.community_id }, item.message)
    : openMessage({ kind: 'conversation', id: item.conversation_id }, asMessage(item.message))

function where(item: InboxItem, currentUserId: string) {
  if (item.place === 'channel')
    return `${channelPlace(item.channel_name, item.channel_kind)} · ${item.community_name ?? 'Community'}`
  const c = conversationsNow()?.find((x) => x.id === item.conversation_id)
  return `${c ? conversationTitle(c, currentUserId) : (item.conversation_name ?? 'Group')} · Group chat`
}

function href({ item, message: m }: Shown) {
  if (item.place === 'group') return `/messages/${item.conversation_id}?m=${m.id}`
  return (
    `/c/${item.community_id}/${m.channel_id}?m=${m.id}` + (m.thread_id ? `&t=${m.thread_id}` : '')
  )
}

/**
 * The inbox (ADR 0049), in the members column's place: across the user's
 * communities and group chats, what mentions them or answers them in the
 * last 30 days, newest first; unread ones stand out. A click opens the
 * message. Group chats can be left out.
 */
export function InboxPanel({
  currentUserId,
  load = listInbox,
  open = opened,
  setGroupChats = setInboxGroupChats,
}: {
  currentUserId: string
  load?: typeof listInbox
  open?: (item: InboxItem) => Promise<Message>
  setGroupChats?: (on: boolean) => Promise<void>
}) {
  const version = useInboxVersion()
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [groupChats, setGroupChatsShown] = useState<boolean>()
  const [items, setItems] = useState<Shown[]>()
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [loadingMore, setLoadingMore] = useState(false)

  const page = useCallback(
    async (before?: string) => {
      const p = await load({ kind: filter, unread: unreadOnly, before })
      const items = await Promise.all(
        p.items.map(async (item) => ({ item, message: await open(item) })),
      )
      return { items, next: p.next, groupChats: p.group_chats }
    },
    [load, open, filter, unreadOnly],
  )

  useEffect(() => {
    let live = true
    page()
      .then((p) => {
        if (!live) return
        setItems(p.items)
        setNext(p.next)
        setGroupChatsShown(p.groupChats)
        setError(undefined)
      })
      .catch((e) => live && setError(message(e)))
    return () => {
      live = false
    }
  }, [page, version])

  async function more() {
    if (!next) return
    setLoadingMore(true)
    try {
      const p = await page(next)
      setItems((all) => [...(all ?? []), ...p.items])
      setNext(p.next)
    } catch (e) {
      setError(message(e))
    } finally {
      setLoadingMore(false)
    }
  }

  // The server tells every device (`inbox_changed`); this list loads again.
  async function toggleGroupChats(on: boolean) {
    setGroupChatsShown(on)
    try {
      await setGroupChats(on)
    } catch (e) {
      setGroupChatsShown(!on)
      setError(message(e))
    }
  }

  return (
    <aside className="search-panel inbox-panel" aria-label="Inbox">
      <header className="search-panel-header">
        <h2>Inbox</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close the inbox"
          title="Close"
          onClick={() => setInboxOpen(false)}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="inbox-filters">
        <div className="inbox-kinds" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="checkbox inbox-unread">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
          />
          Unread only
        </label>
        <label className="checkbox inbox-unread">
          <input
            type="checkbox"
            checked={groupChats ?? true}
            disabled={groupChats === undefined}
            onChange={(e) => void toggleGroupChats(e.target.checked)}
          />
          Group chats
        </label>
      </div>
      {error && <p className="search-note">{error}</p>}
      {!items && !error && <Skeleton kind="messages" rows={4} />}
      {items?.length === 0 && (
        <EmptyState className="small">
          <p className="search-note">
            {unreadOnly ? 'All caught up.' : 'Nothing here yet.'}
            <br />
            <span className="muted">
              When someone mentions you or replies to you in your communities
              {groupChats === false ? '' : ' or group chats'}, it shows up here.
            </span>
          </p>
        </EmptyState>
      )}
      {items && items.length > 0 && (
        <ol className="search-hits">
          {items.map((s) => {
            const { item: it, message: m } = s
            const name = m.author?.display_name ?? 'Deleted user'
            const files = m.attachments?.length ?? 0
            const quote =
              it.kind === 'reply' && m.reply_to && !m.reply_to.deleted ? m.reply_to : null
            return (
              <li key={m.id} className={it.unread ? 'inbox-item unread' : 'inbox-item'}>
                <button
                  type="button"
                  className="search-hit"
                  // Named by everything it shows, place and text too (WCAG
                  // 2.5.3, ADR 0059); the parts are spaced for that.
                  onClick={() => navigate(href(s))}
                >
                  <span className="search-hit-place">{where(it, currentUserId)}</span>{' '}
                  <span className="search-hit-head">
                    <Avatar
                      id={m.author?.id ?? 'deleted'}
                      name={name}
                      size="small"
                      avatar={m.author?.avatar}
                    />
                    <strong>{name}</strong>{' '}
                    <span className={`inbox-why ${it.kind}`}>
                      {it.kind === 'everyone' ? `@${m.mention ?? 'everyone'}` : WHY[it.kind]}
                    </span>{' '}
                    <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
                  </span>{' '}
                  {quote && (
                    <span className="inbox-quote">
                      {quote.voice
                        ? 'Voice message'
                        : plainText(quote.text ?? '') || (quote.sticker ? 'Sticker' : 'A file')}
                    </span>
                  )}{' '}
                  <span className="search-hit-text">
                    {m.locked
                      ? 'This message cannot be opened on this device yet.'
                      : plainText(m.text) || (m.sticker ? 'Sticker' : '')}
                    {files > 0 && (
                      <span className="muted">
                        {m.text ? ' · ' : ''}
                        {files === 1 ? '1 file' : `${files} files`}
                      </span>
                    )}
                  </span>
                  {it.unread && <span className="visually-hidden">, unread</span>}
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {next && (
        <button
          type="button"
          className="secondary search-more"
          disabled={loadingMore}
          onClick={() => void more()}
        >
          {loadingMore ? 'Loading…' : 'Older'}
        </button>
      )}
    </aside>
  )
}

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Could not load your inbox.')
