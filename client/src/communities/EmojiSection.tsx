// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { CustomEmojiImage } from '../ui/CustomEmojiImage'
import {
  addCustomEmoji,
  emojiName,
  nameProblem,
  removeCustomEmoji,
  renameCustomEmoji,
  useCustomEmoji,
  type CustomEmoji,
} from './customEmoji'

const failed = (e: unknown, fallback: string) =>
  e instanceof ApiError || e instanceof Error ? e.message : fallback

/**
 * Owner and moderators: the community's own emoji (ADR 0038). A picture is
 * drawn again as a 128 px PNG and encrypted before it leaves the device.
 */
export function EmojiSection({ communityId }: { communityId: string }) {
  const { list, max, loaded } = useCustomEmoji(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage('Choose a picture.')
    const problem = nameProblem(name, list)
    if (problem) return setMessage(problem)
    setMessage(undefined)
    setBusy(true)
    const added = { file, name }
    try {
      await addCustomEmoji(communityId, file, name)
      // Cleared unless another picture was chosen meanwhile.
      setFile((f) => (f === added.file ? null : f))
      setName((n) => (n === added.name ? '' : n))
      if (picker.current?.files?.[0] === added.file) picker.current.value = ''
    } catch (e) {
      setMessage(failed(e, 'Could not add the emoji.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">
        {list.length} of {max} emoji. Members can use them in this community's messages and
        reactions.
      </p>
      {!full && (
        <form className="stack-form" aria-label="New emoji" onSubmit={(e) => void add(e)}>
          <label>
            Picture (PNG, JPEG, GIF or WebP)
            <input
              ref={picker}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                // The name follows the file until the user writes one.
                if (picked && (!name || (file && name === emojiName(file.name))))
                  setName(emojiName(picked.name))
                setFile(picked)
              }}
            />
          </label>
          <label>
            Name
            <input
              value={name}
              maxLength={32}
              aria-describedby="emoji-name-hint"
              onChange={(e) => setName(e.target.value.toLowerCase())}
            />
          </label>
          <p id="emoji-name-hint" className="muted emoji-hint">
            Typed as :{name || 'name'}: in messages. Letters a-z, digits and _.
          </p>
          <button type="submit" disabled={busy}>
            {busy ? 'Adding…' : 'Add emoji'}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={`A community can have at most ${max} emoji.`} />}
      {!loaded ? (
        <Skeleton kind="lines" rows={3} />
      ) : (
        list.length > 0 && (
          <ul className="plain-list emoji-list" aria-label="Community emoji">
            {list.map((e) => (
              <EmojiRow key={e.id} communityId={communityId} emoji={e} others={list} />
            ))}
          </ul>
        )
      )}
    </>
  )
}

function EmojiRow({
  communityId,
  emoji,
  others,
}: {
  communityId: string
  emoji: CustomEmoji
  others: CustomEmoji[]
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(emoji.name)
  const [message, setMessage] = useState<string>()

  async function rename(event: FormEvent) {
    event.preventDefault()
    if (name === emoji.name) return setEditing(false)
    const problem = nameProblem(name, others, emoji.id)
    if (problem) return setMessage(problem)
    try {
      await renameCustomEmoji(communityId, emoji, name)
      setEditing(false)
      setMessage(undefined)
    } catch (e) {
      setMessage(failed(e, 'Could not rename the emoji.'))
    }
  }

  async function remove() {
    if (!window.confirm(`Delete :${emoji.name}:? Reactions with it go too.`)) return
    try {
      await removeCustomEmoji(communityId, emoji)
    } catch (e) {
      setMessage(failed(e, 'Could not delete the emoji.'))
    }
  }

  return (
    <li>
      <CustomEmojiImage emoji={emoji} size={32} label={false} />
      {editing ? (
        <form className="emoji-rename" onSubmit={(e) => void rename(e)}>
          <input
            aria-label={`New name for :${emoji.name}:`}
            value={name}
            maxLength={32}
            autoFocus
            onChange={(e) => setName(e.target.value.toLowerCase())}
          />
          <button type="submit">Save</button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setName(emoji.name)
              setEditing(false)
              setMessage(undefined)
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <span className="emoji-name">:{emoji.name}:</span>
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
