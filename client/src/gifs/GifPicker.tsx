// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, useState } from 'react'
import type { Sticker } from '../communities/stickers'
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
  'too-big': 'That GIF is over 8 MB.',
  full: 'You have 100 favorite GIFs: remove one first.',
  'not-gif': 'That file is not a GIF.',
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
}: {
  onPick: (gif: FavoriteGif) => void
  /** The community's stickers; with `onSticker`, shown in a tab of their own. */
  stickers?: Sticker[]
  onSticker?: (sticker: Sticker) => void
}) {
  const [tab, setTab] = useState<'gifs' | 'stickers'>('gifs')
  if (!onSticker) return <FavoriteGifs onPick={onPick} />
  return (
    <div className="gif-picker">
      <div className="column-tabs" role="tablist" aria-label="GIFs and stickers">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'gifs'}
          onClick={() => setTab('gifs')}
        >
          GIFs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stickers'}
          onClick={() => setTab('stickers')}
        >
          Stickers
        </button>
      </div>
      {tab === 'gifs' ? (
        <FavoriteGifs onPick={onPick} />
      ) : (
        <StickerGrid stickers={stickers ?? []} onPick={onSticker} />
      )}
    </div>
  )
}

/** The community's stickers, one click to send. */
function StickerGrid({
  stickers,
  onPick,
}: {
  stickers: Sticker[]
  onPick: (sticker: Sticker) => void
}) {
  const [pointed, setPointed] = useState<string>()
  if (stickers.length === 0)
    return (
      <p className="muted gif-picker-empty">
        This community has no stickers yet. Its owner and moderators add them in its settings.
      </p>
    )
  return (
    <ul className="sticker-grid" aria-label="Stickers">
      {stickers.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            className="sticker-pick"
            aria-label={`Send ${s.name}`}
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
  const all = useFavoriteGifs()
  const input = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState<string>()
  const [pointed, setPointed] = useState<string>()

  async function add(files: FileList) {
    setNote(undefined)
    for (const file of files) {
      const result = await addFavoriteGif(file, { name: file.name }).catch(() => 'failed' as const)
      if (result !== 'added') {
        setNote(result === 'failed' ? 'Could not add the GIF.' : NOT_ADDED[result])
        return
      }
    }
  }

  return (
    <div className="gif-picker gif-favorites">
      <div className="gif-picker-head">
        <h2>Favorite GIFs</h2>
        <button type="button" className="secondary" onClick={() => input.current?.click()}>
          <Icon name="plus" /> Add a GIF
        </button>
        <input
          ref={input}
          type="file"
          accept="image/gif"
          multiple
          hidden
          aria-label="GIF files to add"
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
        <p className="muted gif-picker-empty">
          No favorite GIFs yet. Star a GIF in a message, or add one from this device.
        </p>
      ) : (
        <ul className="gif-grid" aria-label="Favorite GIFs">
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
                  aria-label={`Send ${f.name}`}
                  onClick={() => onPick(f)}
                  onFocus={() => setPointed(f.id)}
                >
                  <GifImage src={link} alt="" active={pointed === f.id} />
                </button>
                <button
                  type="button"
                  className="icon-button gif-unstar"
                  aria-label={`Remove ${f.name} from favorites`}
                  title="Remove from favorites"
                  onClick={() => void removeFavoriteGif(f.id)}
                >
                  <Icon name="close" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className="muted gif-picker-foot">Kept on this device only.</p>
    </div>
  )
}
