// SPDX-License-Identifier: AGPL-3.0-only
import { mentionable, mentionNamer } from '../communities/mentionNames'
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { Skeleton } from '../ui/Skeleton'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useKeptState } from '../data/useKeptState'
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
import { listUpcomingReminders } from '../api/reminders'
import { changeReminder, useRemindersVersion } from '../reminders/remindersStore'
import { whenAhead } from '../communities/when'

type Shown = { item: InboxItem; message: Message }

/** The filters; each is named by `inbox.filter_<id>`. */
const FILTERS: InboxFilter[] = ['all', 'mentions', 'replies', 'calls', 'groups', 'reminders']

/** An item's message opened on the device (ADR 0030). */
const opened = (item: InboxItem): Promise<Message> =>
  item.place === 'channel'
    ? openMessage({ kind: 'community', id: item.community_id }, item.message)
    : openMessage({ kind: 'conversation', id: item.conversation_id }, asMessage(item.message))

/** Why a group post is here: a join, and how full it is now (ADR 0118). */
/** Which ends of a sideways row hide more of it: "start", "end", "both" or none. */
function edges(row: HTMLElement) {
  const start = row.scrollLeft > 2
  const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 2
  return start && end ? 'both' : start ? 'start' : end ? 'end' : undefined
}

function groupWhy(g: { count: number; size: number }) {
  return g.count >= g.size
    ? t('inbox.why_groupFull', { count: g.count, size: g.size })
    : t('inbox.why_group', { count: g.count, size: g.size })
}

function where(item: InboxItem, currentUserId: string) {
  if (item.place === 'channel')
    return `${channelPlace(item.channel_name, item.channel_kind)} · ${item.community_name ?? t('inbox.community')}`
  if (item.place === 'direct') return t('inbox.directMessage')
  const c = conversationsNow()?.find((x) => x.id === item.conversation_id)
  return t('inbox.inGroupChat', {
    name: c ? conversationTitle(c, currentUserId) : (item.conversation_name ?? t('inbox.group')),
  })
}

function href({ item, message: m }: Shown) {
  if (item.place !== 'channel') return `/messages/${item.conversation_id}?m=${m.id}`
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
  people = mentionable,
  loadUpcoming = listUpcomingReminders,
  cancel = (s: Shown) =>
    changeReminder(s.item.place === 'channel' ? 'channel' : 'conversation', s.message.id, null),
}: {
  currentUserId: string
  load?: typeof listInbox
  /** The reminders not yet due, shown over the due ones (ADR 0152). */
  loadUpcoming?: () => Promise<InboxItem[]>
  cancel?: (s: Shown) => Promise<void>
  open?: (item: InboxItem) => Promise<Message>
  setGroupChats?: (on: boolean) => Promise<void>
  /** Who can be mentioned where an item is: mentions show their names. */
  people?: typeof mentionable
}) {
  const { t } = useTranslation()
  const version = useInboxVersion()
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [groupChats, setGroupChatsShown] = useState<boolean>()
  const [items, setItems] = useKeptState<Shown[]>(`inbox:${currentUserId}:${filter}:${unreadOnly}`)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [loadingMore, setLoadingMore] = useState(false)
  // The filters are one row that scrolls sideways when they do not fit; its
  // ends fade where more of them are (ADR 0140).
  const kinds = useRef<HTMLDivElement>(null)
  const [fades, setFades] = useState<string>()
  useLayoutEffect(() => {
    const row = kinds.current
    if (!row) return
    const update = () => setFades(edges(row))
    update()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(update)
    watch.observe(row)
    return () => watch.disconnect()
  }, [])

  // Items opened on the device, with mentions named.
  const show = useCallback(
    (list: InboxItem[]): Promise<Shown[]> => {
      const name = mentionNamer(people)
      return Promise.all(
        list.map(async (item) => {
          const m = await open(item)
          const place =
            item.place === 'channel'
              ? { communityId: item.community_id }
              : { conversationId: item.conversation_id }
          return { item, message: { ...m, text: await name(place, m.text, m.mentions) } }
        }),
      )
    },
    [open, people],
  )

  const page = useCallback(
    async (before?: string) => {
      const p = await load({ kind: filter, unread: unreadOnly, before })
      return { items: await show(p.items), next: p.next, groupChats: p.group_chats }
    },
    [load, show, filter, unreadOnly],
  )

  // Reminders: the ones still to come, over the ones that came (ADR 0152).
  // Loaded again when the user's reminders change, on any device.
  const remindersVersion = useRemindersVersion()
  const [upcoming, setUpcoming] = useState<Shown[]>()
  useEffect(() => {
    if (filter !== 'reminders') return
    let live = true
    loadUpcoming()
      .then(show)
      .then((list) => live && setUpcoming(list))
      .catch(() => live && setUpcoming([]))
    return () => {
      live = false
    }
  }, [filter, loadUpcoming, show, remindersVersion, version])
  const comingUp = filter === 'reminders' && !unreadOnly ? (upcoming ?? []) : []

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
  }, [page, version, setItems])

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
    <aside className="search-panel inbox-panel" aria-label={t('inbox.inbox')}>
      <header className="search-panel-header">
        <h2>{t('inbox.inbox')}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t('inbox.closeTheInbox')}
          title={t('inbox.close')}
          onClick={() => setInboxOpen(false)}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="inbox-filters">
        <div
          ref={kinds}
          className="inbox-kinds"
          role="group"
          aria-label={t('inbox.show')}
          data-more={fades}
          onScroll={(e) => setFades(edges(e.currentTarget))}
          // A mouse wheel turns the row too.
          onWheel={(e) => {
            if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY
          }}
        >
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={(e) => {
                setFilter(f)
                e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
              }}
            >
              {t(`inbox.filter_${f}`)}
            </button>
          ))}
        </div>
        <label className="checkbox inbox-unread">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
          />
          {t('inbox.unreadOnly')}
        </label>
        <label className="checkbox inbox-unread">
          <input
            type="checkbox"
            checked={groupChats ?? true}
            disabled={groupChats === undefined}
            onChange={(e) => void toggleGroupChats(e.target.checked)}
          />
          {t('inbox.groupChats')}
        </label>
      </div>
      {error && <p className="search-note">{error}</p>}
      {!items && !error && <Skeleton kind="messages" rows={4} />}
      {comingUp.length > 0 && (
        <section className="inbox-upcoming" aria-labelledby="inbox-upcoming-title">
          <h3 id="inbox-upcoming-title" className="section-title">
            {t('inbox.upcoming')}
          </h3>
          <ol className="search-hits">
            {comingUp.map((s) => {
              const name = s.message.author?.display_name ?? t('inbox.deletedUser')
              const at = s.item.reminder?.at ?? ''
              return (
                <li key={s.message.id} className="inbox-item reminder-ahead">
                  <button type="button" className="search-hit" onClick={() => navigate(href(s))}>
                    <span className="search-hit-place">{where(s.item, currentUserId)}</span>{' '}
                    <span className="search-hit-head">
                      <Avatar
                        id={s.message.author?.id ?? 'deleted'}
                        name={name}
                        size="small"
                        avatar={s.message.author?.avatar}
                      />
                      <strong>{name}</strong>{' '}
                      <span className="inbox-why reminder">
                        <Icon name="clock" />
                        {t('reminders.reminderAt', { when: whenAhead(at) })}
                      </span>
                    </span>{' '}
                    <span className="search-hit-text">
                      {s.message.locked
                        ? t('inbox.thisMessageCannotBeOpened')
                        : plainText(s.message.text) ||
                          (s.message.sticker ? t('inbox.sticker') : '')}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-button inbox-cancel"
                    aria-label={t('reminders.cancel')}
                    title={t('reminders.cancel')}
                    onClick={() => void cancel(s).catch(() => undefined)}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      )}
      {items?.length === 0 && comingUp.length === 0 && (
        <EmptyState className="small">
          <p className="search-note">
            {unreadOnly ? t('inbox.allCaughtUp') : t('inbox.nothingHereYet')}
            <br />
            <span className="muted">
              {filter === 'calls'
                ? t('inbox.emptyHintCalls')
                : filter === 'groups'
                  ? t('inbox.emptyHintGroupPosts')
                  : filter === 'reminders'
                    ? t('inbox.emptyHintReminders')
                    : groupChats === false
                      ? t('inbox.emptyHint')
                      : t('inbox.emptyHintGroups')}
            </span>
          </p>
        </EmptyState>
      )}
      {items && items.length > 0 && comingUp.length > 0 && (
        <h3 className="section-title inbox-part-title">{t('inbox.due')}</h3>
      )}
      {items && items.length > 0 && (
        <ol className="search-hits">
          {items.map((s) => {
            const { item: it, message: m } = s
            // A group post is about who joined, not who wrote it (ADR 0118).
            const joiner = it.kind === 'group' ? it.group?.joined[0] : undefined
            const who = joiner ?? m.author
            const name = who?.display_name ?? t('inbox.deletedUser')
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
                      id={who?.id ?? 'deleted'}
                      name={name}
                      size="small"
                      avatar={who?.avatar}
                    />
                    <strong>{name}</strong>{' '}
                    <span className={`inbox-why ${it.kind}`}>
                      {it.kind === 'call' && <Icon name="phone" />}
                      {it.kind === 'group' && <Icon name="gamepad" />}
                      {it.kind === 'reminder' && <Icon name="clock" />}
                      {it.kind === 'everyone'
                        ? `@${m.mention ?? 'everyone'}`
                        : it.kind === 'group' && it.group
                          ? groupWhy(it.group)
                          : t(`inbox.why_${it.kind}`)}
                    </span>{' '}
                    <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
                  </span>{' '}
                  {quote && (
                    <span className="inbox-quote">
                      {quote.voice
                        ? t('inbox.voiceMessage')
                        : plainText(quote.text ?? '') ||
                          (quote.sticker ? t('inbox.sticker') : t('inbox.aFile'))}
                    </span>
                  )}{' '}
                  {it.kind !== 'call' && (
                    <span className="search-hit-text">
                      {m.locked
                        ? t('inbox.thisMessageCannotBeOpened')
                        : plainText(m.text) || (m.sticker ? t('inbox.sticker') : '')}
                      {files > 0 && (
                        <span className="muted">
                          {m.text ? ' · ' : ''}
                          {t('inbox.files', { count: files })}
                        </span>
                      )}
                    </span>
                  )}
                  {it.unread && <span className="visually-hidden">{t('inbox.unread')}</span>}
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
          {loadingMore ? t('inbox.loading') : t('inbox.older')}
        </button>
      )}
    </aside>
  )
}

const message = (e: unknown) =>
  e instanceof ApiError ? e.message : t('inbox.couldNotLoadYourInbox')
