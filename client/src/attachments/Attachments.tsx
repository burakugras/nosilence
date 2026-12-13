// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useEffect, useState } from 'react'
import { GifImage } from '../gifs/GifImage'
import {
  addFavoriteGif,
  favoriteOf,
  removeFavoriteGif,
  useFavoriteGifs,
  type AddResult,
} from '../gifs/favorites'
import { Icon } from '../ui/Icon'
import { VoicePlayer } from '../voiceMessages/VoicePlayer'
import { formatSize, isImage, isVideo, isVoice, open, type AttachmentMeta } from './files'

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
 * (ADR 0046), others to download.
 */
export function Attachments({ files }: { files: AttachmentMeta[] }) {
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null)
  return (
    <div className="attachments">
      {files.map((f) =>
        isImage(f.type) ? (
          <Picture key={f.id} meta={f} onOpen={(src) => setViewing({ src, name: f.name })} />
        ) : isVideo(f.type) ? (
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
      {viewing && <Viewer {...viewing} onClose={() => setViewing(null)} />}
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

function Picture({ meta, onOpen }: { meta: AttachmentMeta; onOpen: (src: string) => void }) {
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
      style={size}
      aria-label={t('attachments.openLarger', { name: meta.name })}
      disabled={!src}
      onClick={() => src && onOpen(src)}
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
  const { t } = useTranslation()
  // Videos are fetched only when played.
  const [play, setPlay] = useState(false)
  const { src, failed } = useOpened(meta, play)
  if (src) return <video className="attachment-video" src={src} controls autoPlay />
  return (
    <button type="button" className="attachment-file" onClick={() => setPlay(true)}>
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
      className="attachment-file"
      // The name holds the visible text (WCAG 2.5.3, ADR 0059).
      aria-label={t('attachments.download', { name: meta.name, detail })}
      onClick={() => void download()}
    >
      <Icon name="file" />
      <span className="attachment-name">{meta.name}</span> <span className="muted">{detail}</span>
      <Icon name="download" />
    </button>
  )
}

/** A picture at full size, over everything; a click or Escape closes it. */
function Viewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const { t } = useTranslation()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="attachment-viewer" role="dialog" aria-label={name} onClick={onClose}>
      <img src={src} alt={name} />
      <a
        className="attachment-viewer-save"
        href={src}
        download={name}
        onClick={(e) => e.stopPropagation()}
      >
        <Icon name="download" /> {t('attachments.save')}
      </a>
    </div>
  )
}
