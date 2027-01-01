// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import type { Message } from '../api/messages'
import {
  fileKind,
  formatSize,
  isImage,
  isVideo,
  isVoice,
  KIND_ICON,
  type AttachmentMeta,
} from '../attachments/files'
import { useDownload, useOpened } from '../attachments/useOpened'
import { Viewer } from '../attachments/Viewer'
import { GifImage } from '../gifs/GifImage'
import { t } from '../i18n'
import { narrow } from '../layout/narrow'
import { navigate } from '../router'
import { formatDate, formatMonth } from '../ui/dates'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { useListKeys } from '../ui/listKeys'
import { Awaited } from '../ui/Awaited'
import { setMediaOpen, type MediaPlace } from './mediaStore'

type Tab = 'media' | 'files'
type Item = { file: AttachmentMeta; message: Message }

const COLUMNS = 3
/** Pages looked through by themselves without finding one for the tab. */
const PATIENCE = 4

const inTab = (tab: Tab, f: AttachmentMeta) => {
  const media = isImage(f.type) || isVideo(f.type)
  // A voice message is part of the talk, not a file to look for.
  return tab === 'media' ? media : !media && !isVoice(f)
}

const itemsOf = (messages: Message[], tab: Tab): Item[] =>
  messages.flatMap((message) =>
    (message.attachments ?? []).filter((f) => inTab(tab, f)).map((file) => ({ file, message })),
  )

/** "Ayşe · 8 Dec 2026" */
const about = ({ author, inserted_at }: Message) =>
  `${author?.display_name ?? t('communities.deletedUser')} · ${formatDate(inserted_at)}`

/**
 * The pictures, videos and files of a channel or conversation (ADR 0162), the
 * newest first, in the members column's place. The server only knows which
 * messages have files; they are opened, and sorted into the two tabs, here.
 */
export function MediaPanel({ place }: { place: MediaPlace }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('media')
  const { messages, more, loading, failed, hasMore } = useFiles(place)
  const [viewing, setViewing] = useState<string>()
  const items = itemsOf(messages ?? [], tab)
  const at = items.findIndex((i) => i.file.id === viewing)

  function show({ message: m }: Item) {
    setViewing(undefined)
    // There the gallery would lie over the message.
    if (narrow()) setMediaOpen(false)
    navigate(`${place.page}?m=${m.id}` + (m.thread_id ? `&t=${m.thread_id}` : ''))
  }

  return (
    <aside className="search-panel media-panel" aria-label={t('media.mediaAndFiles')}>
      <header className="search-panel-header">
        <h2>{t('media.mediaAndFiles')}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t('media.closeMediaAndFiles')}
          title={t('media.close')}
          onClick={() => setMediaOpen(false)}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="segmented media-tabs" role="radiogroup" aria-label={t('media.show')}>
        {(['media', 'files'] as const).map((name) => (
          <label key={name} className={tab === name ? 'on' : undefined}>
            <input
              type="radio"
              name="media-tab"
              checked={tab === name}
              onChange={() => setTab(name)}
            />
            {t(`media.tab_${name}`)}
          </label>
        ))}
      </div>
      {items.length > 0 &&
        (tab === 'media' ? (
          <Grid items={items} onOpen={(i) => setViewing(i.file.id)} />
        ) : (
          <FileList items={items} onShow={show} />
        ))}
      {messages && items.length === 0 && !hasMore && (
        <EmptyState className="small">
          <p className="search-note muted">{t(`media.none_${tab}`)}</p>
        </EmptyState>
      )}
      {!messages && (
        <Awaited
          failed={failed}
          again={() => void more()}
          kind="messages"
          rows={4}
          label={t('media.loading')}
          className="small"
        />
      )}
      {messages && failed && (
        <p className="search-note" role="alert">
          {t('media.couldNotLoad')}
        </p>
      )}
      {messages && (hasMore || failed) && (
        <More
          // Each tab looks on its own.
          key={tab}
          found={items.length}
          pages={messages?.length ?? 0}
          loading={loading}
          failed={failed}
          more={more}
        />
      )}
      {at >= 0 && (
        <Viewer
          items={items.map((i) => i.file)}
          index={at}
          about={about(items[at].message)}
          onIndex={(i) => setViewing(items[i].file.id)}
          onShow={() => show(items[at])}
          onClose={() => setViewing(undefined)}
        />
      )}
    </aside>
  )
}

/** The messages with files, page by page, following what is sent and deleted. */
function useFiles({ id, files, generation, subscribe }: MediaPlace) {
  const [messages, setMessages] = useState<Message[]>()
  // Where the next page starts: kept apart, as that message may be deleted.
  const [before, setBefore] = useState<number>()
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  // Deleted while a page was on its way: not to come back with it.
  const gone = useRef(new Set<string>())
  const run = useRef(0)

  const add = (page: Message[], fresh: boolean) =>
    setMessages((was) => {
      const all = new Map([...(fresh ? [] : (was ?? [])), ...page].map((m) => [m.id, m]))
      return [...all.values()].filter((m) => !gone.current.has(m.id)).sort((a, b) => b.seq - a.seq)
    })

  // `from` undefined: from the newest, again after the connection was lost.
  async function load(from: number | undefined) {
    const mine = ++run.current
    setLoading(true)
    // Nothing shown yet: that it did not come stays until it does.
    if (messages) setFailed(false)
    try {
      const page = await files(id, from)
      if (mine !== run.current) return
      setFailed(false)
      add(page.messages, from === undefined)
      setBefore(page.messages.at(-1)?.seq)
      setHasMore(page.has_more)
    } catch {
      if (mine === run.current) setFailed(true)
    } finally {
      if (mine === run.current) setLoading(false)
    }
  }
  useEffect(() => {
    void load(undefined)
    return () => {
      // An answer still on its way is for nobody.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      run.current++
    }
    // `load` changes with every render; only these start over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, files, generation])

  useEffect(
    () =>
      subscribe((event) => {
        const drop = (test: (m: Message) => boolean) =>
          setMessages((ms) => ms?.filter((m) => !test(m)))
        if (event.type === 'message_created' && event.message.channel_id === id) {
          if (event.message.attachments?.length) add([event.message], false)
        }
        if (event.type === 'message_deleted' && event.channel_id === id) {
          gone.current.add(event.id)
          drop((m) => m.id === event.id)
        }
        // A thread's first message emptied but kept (ADR 0040).
        if (event.type === 'message_updated' && event.message.deleted) {
          gone.current.add(event.message.id)
          drop((m) => m.id === event.message.id)
        }
        if (event.type === 'messages_deleted') {
          event.ids.forEach((m) => gone.current.add(m))
          drop((m) => event.ids.includes(m.id))
        }
        if (event.type === 'account_deleted' && event.messages_deleted)
          drop((m) => m.author?.id === event.user_id)
      }),
    [subscribe, id],
  )
  return { messages, loading, failed, hasMore, more: () => load(messages ? before : undefined) }
}

/**
 * The next page: by itself when the end comes in sight, or with a click. A
 * tab few files belong to looks through some pages, then waits to be asked.
 */
function More({
  found,
  pages,
  loading,
  failed,
  more,
}: {
  found: number
  pages: number
  loading: boolean
  failed: boolean
  more: () => Promise<void>
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLButtonElement>(null)
  const next = useRef(more)
  useEffect(() => {
    next.current = more
  })
  const idle = useRef({ found, tries: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el || loading || failed || typeof IntersectionObserver === 'undefined') return
    if (idle.current.found !== found) idle.current = { found, tries: 0 }
    if (idle.current.tries >= PATIENCE) return
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((s) => s.isIntersecting)) return
      watch.disconnect()
      idle.current.tries++
      void next.current()
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [found, pages, loading, failed])
  return (
    <button
      ref={ref}
      type="button"
      className="secondary search-more"
      disabled={loading}
      onClick={() => {
        idle.current.tries = 0
        void more()
      }}
    >
      {loading ? t('media.loading') : failed ? t('media.tryAgain') : t('media.lookFurtherBack')}
    </button>
  )
}

/** Runs of items of one month, the list being by date already. */
function byMonth(items: Item[]) {
  const months: { name: string; items: Item[] }[] = []
  for (const item of items) {
    const name = formatMonth(item.message.inserted_at)
    if (months.at(-1)?.name !== name) months.push({ name, items: [] })
    months.at(-1)!.items.push(item)
  }
  return months
}

/** Pictures and videos, three in a row; one stop for Tab, arrows inside (ADR 0090). */
function Grid({ items, onOpen }: { items: Item[]; onOpen: (item: Item) => void }) {
  const list = useRef<HTMLDivElement>(null)
  useListKeys(list)
  return (
    <div className="media-months" ref={list}>
      {byMonth(items).map((month) => (
        <section key={month.name} aria-label={month.name}>
          <h3 className="section-title as-typed">{month.name}</h3>
          <div className="media-grid">
            {Array.from({ length: Math.ceil(month.items.length / COLUMNS) }, (_, row) => (
              <div key={row} className="media-row" data-keys-row>
                {month.items.slice(row * COLUMNS, (row + 1) * COLUMNS).map((i) => (
                  <Tile key={i.file.id} item={i} onOpen={() => onOpen(i)} />
                ))}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Whether an element has come near the visible part of the page yet. */
function useNear(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (near || !ref.current) return
    const watch = new IntersectionObserver(
      (seen) => seen.some((s) => s.isIntersecting) && setNear(true),
      { rootMargin: '300px' },
    )
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [near, ref])
  return near
}

function Tile({ item, onOpen }: { item: Item; onOpen: () => void }) {
  const { t } = useTranslation()
  const { file, message } = item
  const ref = useRef<HTMLButtonElement>(null)
  const near = useNear(ref)
  const video = isVideo(file.type)
  // Pictures are fetched as they come near; a video only when it is opened.
  const { src, failed } = useOpened(file, near && !video)
  const label = t(video ? 'media.openVideo' : 'media.openPicture', {
    name: file.name,
    size: formatSize(file.size),
    about: about(message),
  })
  return (
    <button
      ref={ref}
      type="button"
      className="media-tile"
      aria-label={label}
      title={`${file.name}\n${about(message)}`}
      onClick={onOpen}
    >
      {video ? (
        <span className="media-video" aria-hidden="true">
          <Icon name="play" />
          {formatSize(file.size)}
        </span>
      ) : src ? (
        file.type === 'image/gif' ? (
          <GifImage src={src} alt="" />
        ) : (
          <img src={src} alt="" />
        )
      ) : (
        failed && <span className="muted">{t('attachments.couldNotOpen')}</span>
      )}
    </button>
  )
}

function FileList({ items, onShow }: { items: Item[]; onShow: (item: Item) => void }) {
  const list = useRef<HTMLUListElement>(null)
  useListKeys(list)
  return (
    <ul className="plain-list media-files" ref={list}>
      {items.map((i) => (
        <FileRow key={i.file.id} item={i} onShow={() => onShow(i)} />
      ))}
    </ul>
  )
}

function FileRow({ item, onShow }: { item: Item; onShow: () => void }) {
  const { t } = useTranslation()
  const { file, message } = item
  const { download, state } = useDownload(file)
  const kind = fileKind(file)
  const detail =
    state === 'busy'
      ? t('attachments.opening')
      : state === 'failed'
        ? t('attachments.couldNotOpen')
        : formatSize(file.size)
  return (
    <li className="media-file" data-keys-row>
      <button
        type="button"
        className="file-kind"
        data-kind={kind}
        aria-label={t('attachments.download', {
          name: file.name,
          detail: `${detail} · ${about(message)}`,
        })}
        title={file.name}
        onClick={() => void download()}
      >
        <Icon name={KIND_ICON[kind]} />
        <span className="media-file-text">
          <span className="attachment-name">{file.name}</span>{' '}
          <span className="muted">
            {detail} · {about(message)}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={t('media.showNameInChat', { name: file.name })}
        title={t('media.showInChat')}
        onClick={onShow}
      >
        <Icon name="chat" />
      </button>
    </li>
  )
}
