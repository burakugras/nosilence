// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { StickerImage } from '../ui/StickerImage'
import {
  addSticker,
  MAX_NAME,
  nameProblem,
  removeSticker,
  renameSticker,
  stickerName,
  useStickers,
  type Sticker,
} from './stickers'

const failed = (e: unknown, fallback: string) =>
  e instanceof ApiError || e instanceof Error ? e.message : fallback

/**
 * Owner and moderators: the community's stickers (ADR 0065). A still picture
 * is drawn again at most 320 px on a side; a moving one is kept as it is.
 * Either is encrypted before it leaves the device.
 */
export function StickersSection({ communityId }: { communityId: string }) {
  const { list, max, loaded } = useStickers(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage('Choose a picture.')
    const problem = nameProblem(name)
    if (problem) return setMessage(problem)
    setMessage(undefined)
    setBusy(true)
    const added = { file, name }
    try {
      await addSticker(communityId, file, name)
      // Cleared unless another picture was chosen meanwhile.
      setFile((f) => (f === added.file ? null : f))
      setName((n) => (n === added.name ? '' : n))
      if (picker.current?.files?.[0] === added.file) picker.current.value = ''
    } catch (e) {
      setMessage(failed(e, 'Could not add the sticker.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">
        {list.length} of {max} stickers. Members send them from the GIF button in this community's
        channels.
      </p>
      {!full && (
        <form className="stack-form" aria-label="New sticker" onSubmit={(e) => void add(e)}>
          <label>
            Picture (PNG, JPEG, GIF or WebP; a moving one up to 512 KB)
            <input
              ref={picker}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                // The name follows the file until the user writes one.
                if (picked && (!name || (file && name === stickerName(file.name))))
                  setName(stickerName(picked.name))
                setFile(picked)
              }}
            />
          </label>
          <label>
            Name
            <input
              value={name}
              maxLength={MAX_NAME}
              aria-describedby="sticker-name-hint"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p id="sticker-name-hint" className="muted emoji-hint">
            Shown on pointing, and read out by screen readers.
          </p>
          <button type="submit" disabled={busy}>
            {busy ? 'Adding…' : 'Add sticker'}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={`A community can have at most ${max} stickers.`} />}
      {!loaded ? (
        <Skeleton kind="lines" rows={3} />
      ) : (
        list.length > 0 && (
          <ul className="plain-list emoji-list sticker-list" aria-label="Community stickers">
            {list.map((s) => (
              <StickerRow key={s.id} communityId={communityId} sticker={s} />
            ))}
          </ul>
        )
      )}
    </>
  )
}

function StickerRow({ communityId, sticker }: { communityId: string; sticker: Sticker }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(sticker.name)
  const [message, setMessage] = useState<string>()

  async function rename(event: FormEvent) {
    event.preventDefault()
    if (name.trim() === sticker.name) return setEditing(false)
    const problem = nameProblem(name)
    if (problem) return setMessage(problem)
    try {
      await renameSticker(communityId, sticker, name)
      setEditing(false)
      setMessage(undefined)
    } catch (e) {
      setMessage(failed(e, 'Could not rename the sticker.'))
    }
  }

  async function remove() {
    if (
      !window.confirm(`Delete the sticker "${sticker.name}"? Messages with it show it as removed.`)
    )
      return
    try {
      await removeSticker(communityId, sticker)
    } catch (e) {
      setMessage(failed(e, 'Could not delete the sticker.'))
    }
  }

  return (
    <li>
      <StickerImage sticker={sticker} size={48} label={false} />
      {editing ? (
        <form className="emoji-rename" onSubmit={(e) => void rename(e)}>
          <input
            aria-label={`New name for ${sticker.name}`}
            value={name}
            maxLength={MAX_NAME}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit">Save</button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setName(sticker.name)
              setEditing(false)
              setMessage(undefined)
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <span className="emoji-name">{sticker.name}</span>
      )}
      {!editing && (
        <span className="row-actions">
          <button type="button" className="link-button" onClick={() => setEditing(true)}>
            Rename
          </button>
          <button type="button" className="link-button quiet-danger" onClick={() => void remove()}>
            Delete
          </button>
        </span>
      )}
      <FormMessage text={message} />
    </li>
  )
}
