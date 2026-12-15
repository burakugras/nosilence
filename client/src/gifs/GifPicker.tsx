// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useRef, useState } from 'react'
import type { Sticker } from '../communities/stickers'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { StickerImage } from '../ui/StickerImage'
import { GifImage } from './GifImage'
import {
  addFavoriteGif,
  removeFavoriteGif,
  useFavoriteGifs,
  type AddResult,
  type FavoriteGif,
} from './favorites'

// Each favorite shown from one local link (the GIF is in memory anyway).
const links = new WeakMap<Blob, string>()

function linkOf(blob: Blob) {
  let link = links.get(blob)
  if (!link) {
    link = URL.createObjectURL(blob)
    links.set(blob, link)
  }
  return link
}

const NOT_ADDED: Partial<Record<AddResult, string>> = {
  get 'too-big'() {
    return t('gifs.tooBig')
  },
  get full() {
    return t('gifs.full')
  },
  get 'not-gif'() {
    return t('gifs.notGif')
  },
}

/**
 * The composer's GIFs (ADR 0042): the favorites kept on this device, one
 * click to send; GIFs added from the device or starred in messages. In a
 * community, a second tab holds its stickers (ADR 0065).
 */
export function GifPicker({
  onPick,
  stickers,
  onSticker,
  onAddStickers,
}: {
  onPick: (gif: FavoriteGif) => void
  /** The community's stickers; with `onSticker`, shown in a tab of their own. */
  stickers?: Sticker[]
  onSticker?: (sticker: Sticker) => void
  /** For those who can add stickers: opens where they are added. */
  onAddStickers?: () => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'gifs' | 'stickers'>('gifs')
  if (!onSticker) return <FavoriteGifs onPick={onPick} />
  return (
    <div className="gif-picker">
      <div className="column-tabs even" role="tablist" aria-label={t('gifs.gifsAndStickers')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'gifs'}
          onClick={() => setTab('gifs')}
        >
          {t('gifs.gifs')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stickers'}
          onClick={() => setTab('stickers')}
        >
          {t('gifs.stickers')}
        </button>
      </div>
      {tab === 'gifs' ? (
        <FavoriteGifs onPick={onPick} />
      ) : (
        <StickerGrid stickers={stickers ?? []} onPick={onSticker} onAdd={onAddStickers} />
      )}
    </div>
  )
}

/** The community's stickers, one click to send. */
function StickerGrid({
  stickers,
  onPick,
  onAdd,
}: {
  stickers: Sticker[]
  onPick: (sticker: Sticker) => void
  onAdd?: () => void
}) {
  const { t } = useTranslation()
  const [pointed, setPointed] = useState<string>()
  if (stickers.length === 0)
    return (
      <EmptyState className="compact gif-picker-empty">
        {onAdd ? (
          <>
            <p>{t('gifs.noStickersYet')}</p>
            <button type="button" onClick={onAdd}>
              <Icon name="plus" />
              {t('gifs.addStickers')}
            </button>
          </>
        ) : (
          <p>{t('gifs.thisCommunityHasNoStickers')}</p>
        )}
      </EmptyState>
    )
  return (
    <ul className="sticker-grid" aria-label={t('gifs.stickers')}>
      {stickers.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            className="sticker-pick"
            aria-label={t('gifs.send', { name: s.name })}
            title={s.name}
            onClick={() => onPick(s)}
            onMouseEnter={() => setPointed(s.id)}
            onMouseLeave={() => setPointed((p) => (p === s.id ? undefined : p))}
            onFocus={() => setPointed(s.id)}
            onBlur={() => setPointed((p) => (p === s.id ? undefined : p))}
          >
            <StickerImage sticker={s} size={88} label={false} active={pointed === s.id} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function FavoriteGifs({ onPick }: { onPick: (gif: FavoriteGif) => void }) {
  const { t } = useTranslation()
  const all = useFavoriteGifs()
  const input = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState<string>()
  const [pointed, setPointed] = useState<string>()

  async function add(files: FileList) {
    setNote(undefined)
    for (const file of files) {
      const result = await addFavoriteGif(file, { name: file.name }).catch(() => 'failed' as const)
      if (result !== 'added') {
        setNote(result === 'failed' ? t('gifs.couldNotAddTheGif') : NOT_ADDED[result])
        return
      }
    }
  }

  return (
    <div className="gif-picker gif-favorites">
      <div className="gif-picker-head">
        <h2>{t('gifs.favoriteGifs')}</h2>
        <button type="button" className="secondary" onClick={() => input.current?.click()}>
          <Icon name="plus" /> {t('gifs.addAGif')}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/gif"
          multiple
          hidden
          aria-label={t('gifs.gifFilesToAdd')}
          onChange={(e) => {
            if (e.target.files) void add(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      <p className="gif-picker-note" role="status">
        {note ?? ''}
      </p>
      {all.length === 0 ? (
        <EmptyState className="compact gif-picker-empty">
          <p>{t('gifs.noFavoriteGifsYetStar')}</p>
        </EmptyState>
      ) : (
        <ul className="gif-grid" aria-label={t('gifs.favoriteGifs')}>
          {all.map((f) => {
            const link = linkOf(f.blob)
            return (
              <li
                key={f.id}
                onMouseEnter={() => setPointed(f.id)}
                onMouseLeave={() => setPointed((p) => (p === f.id ? undefined : p))}
              >
                <button
                  type="button"
                  className="gif-pick"
                  aria-label={t('gifs.send', { name: f.name })}
                  onClick={() => onPick(f)}
                  onFocus={() => setPointed(f.id)}
                >
                  <GifImage src={link} alt="" active={pointed === f.id} />
                </button>
                <button
                  type="button"
                  className="icon-button gif-unstar"
                  aria-label={t('gifs.removeFromFavorites', { name: f.name })}
                  title={t('gifs.removeFromFavorites2')}
                  onClick={() => void removeFavoriteGif(f.id)}
                >
                  <Icon name="close" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className="muted gif-picker-foot">{t('gifs.keptOnThisDeviceOnly')}</p>
    </div>
  )
}
