// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, useState } from 'react'
import { Icon } from '../ui/Icon'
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
 * click to send; GIFs added from the device or starred in messages.
 */
export function GifPicker({ onPick }: { onPick: (gif: FavoriteGif) => void }) {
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
    <div className="gif-picker">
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
