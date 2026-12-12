// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { useEffect, useState } from 'react'
import { asMessage } from '../api/conversations'
import { ApiError } from '../api/http'
import type { Message } from '../api/messages'
import { listSaved, type SavedEntry, type SavedKind } from '../api/saved'
import { channelPlace } from '../communities/channelName'
import { plainText } from '../communities/format'
import { when } from '../communities/when'
import { openMessage } from '../keys/sealedMessages'
import { navigate } from '../router'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { setSavedOpen, toggleSaved, useSavedVersion } from './savedStore'

type Shown = { entry: string; kind: SavedKind; message: Message; place: string; href: string }

/** A saved message opened, with where it is and its page. */
async function shown(e: SavedEntry, currentUserId: string): Promise<Shown> {
  if (e.kind === 'channel') {
    const m = await openMessage({ kind: 'community', id: e.community_id }, e.message)
    return {
      entry: e.id,
      kind: 'channel',
      message: m,
      place: `${channelPlace(e.channel_name, e.channel_kind)} · ${e.community_name ?? 'Community'}`,
      href:
        `/c/${e.community_id}/${m.channel_id}?m=${m.id}` + (m.thread_id ? `&t=${m.thread_id}` : ''),
    }
  }
  const m = await openMessage(
    { kind: 'conversation', id: e.message.conversation_id },
    asMessage(e.message),
  )
  const c = conversationsNow()?.find((x) => x.id === m.channel_id)
  return {
    entry: e.id,
    kind: 'conversation',
    message: m,
    place: c ? conversationTitle(c, currentUserId) : 'Conversation',
    href: `/messages/${m.channel_id}?m=${m.id}`,
  }
}

/**
 * The user's saved messages (ADR 0043), newest saved first, in the members
 * column's place: each opens where it is; it can be let go from here.
 */
export function SavedPanel({ currentUserId }: { currentUserId: string }) {
  const version = useSavedVersion()
  const [items, setItems] = useState<Shown[]>()
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let live = true
    listSaved()
      .then(async (page) => {
        const opened = await Promise.all(page.saved.map((e) => shown(e, currentUserId)))
        if (!live) return
        setItems(opened)
        setNext(page.next)
        setError(undefined)
      })
      .catch((e) => live && setError(message(e)))
    return () => {
      live = false
    }
  }, [version, currentUserId])

  async function more() {
    if (!next) return
    setLoadingMore(true)
    try {
      const page = await listSaved(next)
      const opened = await Promise.all(page.saved.map((e) => shown(e, currentUserId)))
      setItems((all) => [...(all ?? []), ...opened])
      setNext(page.next)
    } catch (e) {
      setError(message(e))
    } finally {
      setLoadingMore(false)
    }
  }

  async function unsave(s: Shown) {
    setItems((all) => all?.filter((x) => x.entry !== s.entry))
    await toggleSaved(s.kind, s.message.id, false).catch((e) => setError(message(e)))
  }

  return (
    <aside className="search-panel saved-panel" aria-label="Saved messages">
      <header className="search-panel-header">
        <h2>Saved messages</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close saved messages"
          title="Close"
          onClick={() => setSavedOpen(false)}
        >
          <Icon name="close" />
        </button>
      </header>
      {error && <p className="search-note">{error}</p>}
      {!items && !error && <Skeleton kind="messages" rows={4} />}
      {items?.length === 0 && (
        <EmptyState className="small">
          <p className="search-note">
            Nothing saved yet.
            <br />
            <span className="muted">Save a message to find it here again. Only you see these.</span>
          </p>
        </EmptyState>
      )}
      {items && items.length > 0 && (
        <ol className="search-hits">
          {items.map((s) => {
            const m = s.message
            const name = m.author?.display_name ?? 'Deleted user'
            const files = m.attachments?.length ?? 0
            return (
              <li key={s.entry} className="saved-item">
                <button type="button" className="search-hit" onClick={() => navigate(s.href)}>
                  <span className="search-hit-place">{s.place}</span>
                  <span className="search-hit-head">
                    <Avatar
                      id={m.author?.id ?? 'deleted'}
                      name={name}
                      size="small"
                      avatar={m.author?.avatar}
                    />
                    <strong>{name}</strong>
                    <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
                  </span>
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
                </button>
                <button
                  type="button"
                  className="icon-button saved-remove"
                  aria-label={`Remove ${name}'s message from saved`}
                  title="Remove from saved"
                  onClick={() => void unsave(s)}
                >
                  <Icon name="close" />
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
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </aside>
  )
}

const message = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Could not load your saved messages.'
