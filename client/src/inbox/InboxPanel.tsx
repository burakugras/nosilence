// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { listInbox, type InboxFilter, type InboxItem } from '../api/inbox'
import type { Message } from '../api/messages'
import { channelPlace } from '../communities/channelName'
import { plainText } from '../communities/format'
import { when } from '../communities/when'
import { openMessage } from '../keys/sealedMessages'
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { EmptyState } from '../ui/Illustration'
import { setInboxOpen, useInboxVersion } from './inboxStore'

type Shown = InboxItem & { message: Message }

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

/** An item with its message opened on the device (ADR 0030). */
async function opened(item: InboxItem): Promise<Shown> {
  const message = await openMessage({ kind: 'community', id: item.community_id }, item.message)
  return { ...item, message }
}

const href = (s: Shown) =>
  `/c/${s.community_id}/${s.message.channel_id}?m=${s.message.id}` +
  (s.message.thread_id ? `&t=${s.message.thread_id}` : '')

/**
 * The inbox (ADR 0049), in the members column's place: across the user's
 * communities, what mentions them or answers them in the last 30 days,
 * newest first; unread ones stand out. A click opens the message.
 */
export function InboxPanel({
  load = listInbox,
  open = opened,
}: {
  load?: typeof listInbox
  open?: (item: InboxItem) => Promise<Shown>
}) {
  const version = useInboxVersion()
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [items, setItems] = useState<Shown[]>()
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [loadingMore, setLoadingMore] = useState(false)

  const page = useCallback(
    async (before?: string) => {
      const p = await load({ kind: filter, unread: unreadOnly, before })
      return { items: await Promise.all(p.items.map(open)), next: p.next }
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
      </div>
      {error && <p className="search-note">{error}</p>}
      {!items && !error && <p className="search-note muted">Loading…</p>}
      {items?.length === 0 && (
        <EmptyState scene={unreadOnly ? 'quiet' : 'letters'} className="small">
          <p className="search-note">
            {unreadOnly ? 'All caught up.' : 'Nothing here yet.'}
            <br />
            <span className="muted">
              When someone mentions you or replies to you in your communities, it shows up here.
            </span>
          </p>
        </EmptyState>
      )}
      {items && items.length > 0 && (
        <ol className="search-hits">
          {items.map((s) => {
            const m = s.message
            const name = m.author?.display_name ?? 'Deleted user'
            const files = m.attachments?.length ?? 0
            const quote =
              s.kind === 'reply' && m.reply_to && !m.reply_to.deleted ? m.reply_to : null
            return (
              <li key={m.id} className={s.unread ? 'inbox-item unread' : 'inbox-item'}>
                <button
                  type="button"
                  className="search-hit"
                  aria-label={`${name}, ${WHY[s.kind].toLowerCase()}${s.unread ? ', unread' : ''}`}
                  onClick={() => navigate(href(s))}
                >
                  <span className="search-hit-place">
                    {channelPlace(s.channel_name, s.channel_kind)} ·{' '}
                    {s.community_name ?? 'Community'}
                  </span>
                  <span className="search-hit-head">
                    <Avatar
                      id={m.author?.id ?? 'deleted'}
                      name={name}
                      size="small"
                      avatar={m.author?.avatar}
                    />
                    <strong>{name}</strong>
                    <span className={`inbox-why ${s.kind}`}>
                      {s.kind === 'everyone' ? `@${m.mention ?? 'everyone'}` : WHY[s.kind]}
                    </span>
                    <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
                  </span>
                  {quote && (
                    <span className="inbox-quote">
                      {quote.voice ? 'Voice message' : plainText(quote.text ?? '') || 'A file'}
                    </span>
                  )}
                  <span className="search-hit-text">
                    {m.locked
                      ? 'This message cannot be opened on this device yet.'
                      : plainText(m.text)}
                    {files > 0 && (
                      <span className="muted">
                        {m.text ? ' · ' : ''}
                        {files === 1 ? '1 file' : `${files} files`}
                      </span>
                    )}
                  </span>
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
