// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { Awaited } from '../ui/Awaited'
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
  reloadCustomEmoji,
  useCustomEmoji,
  type CustomEmoji,
} from './customEmoji'
import { FilePick } from '../ui/FilePick'
import { confirmAction } from '../ui/confirm'

const failed = (e: unknown, fallback: string) =>
  e instanceof ApiError || e instanceof Error ? e.message : fallback

/**
 * Owner and moderators: the community's own emoji (ADR 0038). A picture is
 * drawn again as a 128 px PNG and encrypted before it leaves the device.
 */
export function EmojiSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const { list, max, loaded, failed: notLoaded } = useCustomEmoji(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage(t('communities.chooseAPicture'))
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
      setMessage(failed(e, t('communities.couldNotAddTheEmoji')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">{t('communities.ofEmojiMembersCanUse', { length: list.length, max })}</p>
      {!full && (
        <form
          className="stack-form"
          aria-label={t('communities.newEmoji')}
          onSubmit={(e) => void add(e)}
        >
          <FilePick
            label={t('communities.picturePngJpegGifOr')}
            accept="image/png,image/jpeg,image/gif,image/webp"
            file={file}
            inputRef={picker}
            preview="picture"
            onPick={(picked) => {
              // The name follows the file until the user writes one.
              if (picked && (!name || (file && name === emojiName(file.name))))
                setName(emojiName(picked.name))
              setFile(picked)
            }}
          />
          <label>
            {t('communities.name')}
            <input
              value={name}
              maxLength={32}
              aria-describedby="emoji-name-hint"
              onChange={(e) => setName(e.target.value.toLowerCase())}
            />
          </label>
          <p id="emoji-name-hint" className="muted emoji-hint">
            {t('communities.typedAsHint', { name: name || t('communities.exampleEmojiName') })}
          </p>
          <button type="submit" disabled={busy}>
            {busy ? t('communities.adding') : t('communities.addEmoji')}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={t('communities.aCommunityCanHaveAt', { max })} />}
      {!loaded ? (
        <Awaited
          failed={!!notLoaded}
          again={() => void reloadCustomEmoji(communityId)}
          kind="lines"
          rows={3}
          className="compact"
        />
      ) : list.length === 0 ? (
        // An empty list says where added ones go (ADR 0095).
        <EmptyState className="compact">
          <p>{t('communities.emojiShowHere')}</p>
        </EmptyState>
      ) : (
        <ul className="plain-list emoji-list" aria-label={t('communities.communityEmoji')}>
          {list.map((e) => (
            <EmojiRow key={e.id} communityId={communityId} emoji={e} others={list} />
          ))}
        </ul>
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
  const { t } = useTranslation()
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
      setMessage(failed(e, t('communities.couldNotRenameTheEmoji')))
    }
  }

  async function remove() {
    const text = t('communities.deleteReactionsWithItGo', { name: emoji.name })
    if (!(await confirmAction(text, t('ui.deleteIt')))) return
    try {
      await removeCustomEmoji(communityId, emoji)
    } catch (e) {
      setMessage(failed(e, t('communities.couldNotDeleteTheEmoji')))
    }
  }

  return (
    <li>
      <CustomEmojiImage emoji={emoji} size={32} label={false} />
      {editing ? (
        <form className="emoji-rename" onSubmit={(e) => void rename(e)}>
          <input
            aria-label={t('communities.newNameFor', { name: emoji.name })}
            value={name}
            maxLength={32}
            autoFocus
            onChange={(e) => setName(e.target.value.toLowerCase())}
          />
          <button type="submit">{t('communities.save')}</button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setName(emoji.name)
              setEditing(false)
              setMessage(undefined)
            }}
          >
            {t('communities.cancel')}
          </button>
        </form>
      ) : (
        <span className="emoji-name">:{emoji.name}:</span>
      )}
      {!editing && (
        <span className="row-actions">
          <button type="button" className="link-button" onClick={() => setEditing(true)}>
            {t('communities.rename')}
          </button>
          <button type="button" className="link-button quiet-danger" onClick={() => void remove()}>
            {t('communities.delete2')}
          </button>
        </span>
      )}
      <FormMessage text={message} />
    </li>
  )
}
