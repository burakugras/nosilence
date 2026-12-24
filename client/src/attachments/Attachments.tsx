// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { GifImage } from '../gifs/GifImage'
import {
  addFavoriteGif,
  favoriteOf,
  removeFavoriteGif,
  useFavoriteGifs,
  type AddResult,
} from '../gifs/favorites'
import { WatchSentButton } from '../watch/WatchButton'
import { Icon } from '../ui/Icon'
import { VoicePlayer } from '../voiceMessages/VoicePlayer'
import {
  fileKind,
  formatSize,
  KIND_ICON,
  isImage,
  isVideo,
  isVoice,
  open,
  type AttachmentMeta,
} from './files'

// The largest a picture shows in the list; its box is sized before it loads,
// so the messages never jump when it arrives.
const MAX_W = 360
const MAX_H = 280

function box(meta: AttachmentMeta) {
  if (!meta.width || !meta.height) return { width: MAX_W, height: 200 }
  const scale = Math.min(1, MAX_W / meta.width, MAX_H / meta.height)
  return { width: Math.round(meta.width * scale), height: Math.round(meta.height * scale) }
}

/**
 * A message's files (ADR 0027): pictures, videos to play, voice messages
 * (ADR 0046), others to download. Two or more pictures share one tidy grid
 * (ADR 0113); a picture opens larger, and the window steps through all of the
 * message's pictures.
 */
export function Attachments({ files }: { files: AttachmentMeta[] }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const pictures = files.filter((f) => isImage(f.type))
  const others = files.filter((f) => !isImage(f.type))
  const show = (f: AttachmentMeta, i: number, tile = false) => (
    <Picture key={f.id} meta={f} tile={tile} onOpen={() => setViewing(i)} />
  )
  return (
    <div className="attachments">
      {pictures.length === 1 && show(pictures[0], 0)}
      {pictures.length > 1 && (
        <div className={`attachment-grid n${pictures.length}`}>
          {pictures.map((f, i) => show(f, i, true))}
        </div>
      )}
      {others.map((f) =>
        isVideo(f.type) ? (
          <Video key={f.id} meta={f} />
        ) : isVoice(f) ? (
          <VoicePlayer
            key={f.id}
            load={() => open(f)}
            duration={f.duration ?? 0}
            peaks={f.peaks ?? ''}
          />
        ) : (
          <FileCard key={f.id} meta={f} />
        ),
      )}
      {viewing !== null && pictures[viewing] && (
        <Viewer
          pictures={pictures}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  )
}

/** Decrypts on show; until then a box of the picture's size. */
function useOpened(meta: AttachmentMeta, now: boolean) {
  const [src, setSrc] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!now) return
    let live = true
    open(meta)
      .then((s) => live && setSrc(s))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [meta, now])
  return { src, failed }
}

function Picture({
  meta,
  onOpen,
  tile = false,
}: {
  meta: AttachmentMeta
  onOpen: () => void
  /** In a grid of pictures: the grid sizes it, the picture fills it. */
  tile?: boolean
}) {
  const { t } = useTranslation()
  const { src, failed } = useOpened(meta, true)
  const size = box(meta)
  const gif = meta.type === 'image/gif'
  // A still GIF plays while pointed at or focused (ADR 0042).
  const [active, setActive] = useState(false)
  const picture = (
    <button
      type="button"
      className="attachment-picture"
      style={tile ? undefined : size}
      aria-label={t('attachments.openLarger', { name: meta.name })}
      disabled={!src}
      onClick={() => src && onOpen()}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
    >
      {src ? (
        gif ? (
          <GifImage
            src={src}
            alt={meta.name}
            width={size.width}
            height={size.height}
            active={active}
          />
        ) : (
          <img src={src} alt={meta.name} width={size.width} height={size.height} />
        )
      ) : (
        <span className="muted">{failed ? t('attachments.couldNotOpen') : ''}</span>
      )}
    </button>
  )
  if (!gif) return picture
  return (
    <div
      className="attachment-gif"
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
    >
      {picture}
      {src && <FavoriteStar meta={meta} src={src} />}
    </div>
  )
}

const NOT_KEPT: Partial<Record<AddResult, string>> = {
  get 'too-big'() {
    return t('attachments.tooBig')
  },
  get full() {
    return t('gifs.full')
  },
  get 'not-gif'() {
    return t('attachments.notGif')
  },
}

/** Keeps a message's GIF among the favorites on this device, or lets it go. */
function FavoriteStar({ meta, src }: { meta: AttachmentMeta; src: string }) {
  const { t } = useTranslation()
  const favorite = favoriteOf(meta.id, useFavoriteGifs())
  const [note, setNote] = useState<string>()
  async function toggle() {
    setNote(undefined)
    if (favorite) return removeFavoriteGif(favorite.id)
    try {
      const blob = await (await fetch(src)).blob()
      const result = await addFavoriteGif(blob, { name: meta.name, source: meta.id })
      setNote(NOT_KEPT[result])
    } catch {
      setNote(t('attachments.couldNotKeepTheGif'))
    }
  }
  const label = favorite
    ? t('attachments.removeFromFavoriteGifs')
    : t('attachments.addToFavoriteGifs')
  return (
    <>
      <button
        type="button"
        className={favorite ? 'icon-button gif-star on' : 'icon-button gif-star'}
        aria-label={label}
        aria-pressed={!!favorite}
        title={label}
        onClick={() => void toggle()}
      >
        <Icon name="star" />
      </button>
      {note && (
        <span className="gif-star-note" role="status">
          {note}
        </span>
      )}
    </>
  )
}

function Video({ meta }: { meta: AttachmentMeta }) {
  // Videos are fetched only when played.
  const [play, setPlay] = useState(false)
  const { src, failed } = useOpened(meta, play)
  return (
    <div className="attachment-video-box">
      {src ? (
        <video className="attachment-video" src={src} controls autoPlay />
      ) : (
        <VideoCard meta={meta} play={play} failed={failed} onPlay={() => setPlay(true)} />
      )}
      {/* In a call: play it for everyone there (ADR 0127). */}
      <WatchSentButton meta={meta} />
    </div>
  )
}

function VideoCard({
  meta,
  play,
  failed,
  onPlay,
}: {
  meta: AttachmentMeta
  play: boolean
  failed: boolean
  onPlay: () => void
}) {
  const { t } = useTranslation()
  return (
    <button type="button" className="attachment-file" onClick={onPlay}>
      <Icon name="play" />
      <span className="attachment-name">{meta.name}</span>
      <span className="muted">
        {failed
          ? t('attachments.couldNotOpen')
          : play
            ? t('attachments.opening')
            : formatSize(meta.size)}
      </span>
    </button>
  )
}

function FileCard({ meta }: { meta: AttachmentMeta }) {
  const { t } = useTranslation()
  const kind = fileKind(meta)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function download() {
    setState('busy')
    try {
      const a = document.createElement('a')
      a.href = await open(meta)
      a.download = meta.name
      a.click()
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  const detail =
    state === 'busy'
      ? t('attachments.opening')
      : state === 'failed'
        ? t('attachments.couldNotOpen')
        : formatSize(meta.size)
  return (
    <button
      type="button"
      className="attachment-file file-kind"
      // The name holds the visible text (WCAG 2.5.3, ADR 0059).
      aria-label={t('attachments.download', { name: meta.name, detail })}
      // The whole name when it is cut short.
      title={meta.name}
      data-kind={kind}
      onClick={() => void download()}
    >
      <Icon name={KIND_ICON[kind]} />
      <span className="attachment-name">{meta.name}</span> <span className="muted">{detail}</span>
      <Icon name="download" />
    </button>
  )
}

const FOCUSABLE = 'button:not([disabled]), a[href]'

/**
 * A message's pictures at full size, over everything (ADR 0113): its name, where
 * it is among them, Save and Close at the top; ←/→ (and the side buttons) step
 * through them. Escape, Close or a click beside the picture closes it; Tab
 * stays inside, and focus goes back to the picture that opened it.
 *
 * Keys are taken here first: in a message, Escape and the arrows otherwise
 * belong to the message list.
 */
function Viewer({
  pictures,
  index,
  onIndex,
  onClose,
}: {
  pictures: AttachmentMeta[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const meta = pictures[index]
  const { src, failed } = useOpened(meta, true)
  const ref = useRef<HTMLDivElement>(null)
  const many = pictures.length > 1
  const step = (by: number) => onIndex((index + by + pictures.length) % pictures.length)

  useEffect(() => {
    const opener = document.activeElement
    ref.current?.querySelector<HTMLElement>('.attachment-viewer-close')?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    e.stopPropagation()
    const take = (run: () => void) => {
      e.preventDefault()
      run()
    }
    if (e.key === 'Escape') return take(onClose)
    if (many && e.key === 'ArrowLeft') return take(() => step(-1))
    if (many && e.key === 'ArrowRight') return take(() => step(1))
    if (e.key !== 'Tab' || !ref.current) return
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length
    take(() => items[next]?.focus())
  }

  return createPortal(
    <div
      ref={ref}
      className="attachment-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={meta.name}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        // Not to the message it came from (the portal still passes it there).
        e.stopPropagation()
        if (
          e.target === e.currentTarget ||
          (e.target as HTMLElement).matches('.attachment-viewer-stage')
        )
          onClose()
      }}
    >
      <div className="attachment-viewer-bar">
        <span className="attachment-viewer-name">{meta.name}</span>
        {many && (
          <span className="attachment-viewer-count">
            {t('attachments.position', { n: index + 1, count: pictures.length })}
          </span>
        )}
        {src && (
          <a className="attachment-viewer-save" href={src} download={meta.name}>
            <Icon name="download" /> {t('attachments.save')}
          </a>
        )}
        <button
          type="button"
          className="attachment-viewer-close"
          aria-label={t('attachments.close')}
          title={t('attachments.close')}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="attachment-viewer-stage">
        {src ? (
          <img src={src} alt={meta.name} />
        ) : (
          <span className="attachment-viewer-note">
            {failed ? t('attachments.couldNotOpen') : t('attachments.opening')}
          </span>
        )}
      </div>
      {many && (
        <>
          <button
            type="button"
            className="attachment-viewer-step previous"
            aria-label={t('attachments.previous')}
            title={t('attachments.previous')}
            onClick={() => step(-1)}
          >
            <Icon name="chevron" />
          </button>
          <button
            type="button"
            className="attachment-viewer-step next"
            aria-label={t('attachments.next')}
            title={t('attachments.next')}
            onClick={() => step(1)}
          >
            <Icon name="chevron" />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
