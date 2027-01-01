// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { Awaited } from '../ui/Awaited'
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
import { useKeptState } from '../data/useKeptState'

type Shown = { entry: string; kind: SavedKind; message: Message; place: string; href: string }

/** A saved message opened, with where it is and its page. */
async function shown(e: SavedEntry, currentUserId: string): Promise<Shown> {
  if (e.kind === 'channel') {
    const m = await openMessage({ kind: 'community', id: e.community_id }, e.message)
    return {
      entry: e.id,
      kind: 'channel',
      message: m,
      place: `${channelPlace(e.channel_name, e.channel_kind)} · ${e.community_name ?? t('saved.community')}`,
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
    place: c ? conversationTitle(c, currentUserId) : t('saved.conversation'),
    href: `/messages/${m.channel_id}?m=${m.id}`,
  }
}

/**
 * The user's saved messages (ADR 0043), newest saved first, in the members
 * column's place: each opens where it is; it can be let go from here.
 */
export function SavedPanel({ currentUserId }: { currentUserId: string }) {
  const { t } = useTranslation()
  const version = useSavedVersion()
  const [items, setItems] = useKeptState<Shown[]>(`saved:${currentUserId}`)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [loadingMore, setLoadingMore] = useState(false)
  const [tries, setTries] = useState(0)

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
  }, [version, tries, currentUserId, setItems])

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
    <aside className="search-panel saved-panel" aria-label={t('saved.savedMessages')}>
      <header className="search-panel-header">
        <h2>{t('saved.savedMessages')}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t('saved.closeSavedMessages')}
          title={t('saved.close')}
          onClick={() => setSavedOpen(false)}
        >
          <Icon name="close" />
        </button>
      </header>
      {items && error && <p className="search-note">{error}</p>}
      {!items && (
        <Awaited
          failed={!!error}
          again={() => setTries((n) => n + 1)}
          kind="messages"
          rows={4}
          className="small"
        />
      )}
      {items?.length === 0 && (
        <EmptyState className="small">
          <p className="search-note">
            {t('saved.nothingSavedYet')}
            <br />
            <span className="muted">{t('saved.saveAMessageToFind')}</span>
          </p>
        </EmptyState>
      )}
      {items && items.length > 0 && (
        <ol className="search-hits">
          {items.map((s) => {
            const m = s.message
            const name = m.webhook?.name ?? m.author?.display_name ?? t('saved.deletedUser')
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
                      ? t('saved.thisMessageCannotBeOpened')
                      : plainText(m.text) || (m.sticker ? t('saved.sticker') : '')}
                    {files > 0 && (
                      <span className="muted">
                        {m.text ? ' · ' : ''}
                        {t('forward.files', { count: files })}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-button saved-remove"
                  aria-label={t('saved.removeSMessageFromSaved', { name })}
                  title={t('saved.removeFromSaved')}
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
          {loadingMore ? t('saved.loading') : t('saved.loadMore')}
        </button>
      )}
    </aside>
  )
}

const message = (e: unknown) =>
  e instanceof ApiError ? e.message : t('saved.couldNotLoadYourSaved')
