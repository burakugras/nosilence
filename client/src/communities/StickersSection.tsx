// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { Awaited } from '../ui/Awaited'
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
  reloadStickers,
  useStickers,
  type Sticker,
} from './stickers'
import { FilePick } from '../ui/FilePick'
import { confirmAction } from '../ui/confirm'

const failed = (e: unknown, fallback: string) =>
  e instanceof ApiError || e instanceof Error ? e.message : fallback

/**
 * Owner and moderators: the community's stickers (ADR 0065). A still picture
 * is drawn again at most 320 px on a side; a moving one is kept as it is.
 * Either is encrypted before it leaves the device.
 */
export function StickersSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const { list, max, loaded, failed: notLoaded } = useStickers(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage(t('communities.chooseAPicture'))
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
      setMessage(failed(e, t('communities.couldNotAddTheSticker')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">
        {t('communities.ofStickersMembersSendThem', { length: list.length, max })}
      </p>
      {!full && (
        <form
          className="stack-form"
          aria-label={t('communities.newSticker')}
          onSubmit={(e) => void add(e)}
        >
          <FilePick
            label={t('communities.picturePngJpegGifOr2')}
            accept="image/png,image/jpeg,image/gif,image/webp"
            file={file}
            inputRef={picker}
            preview="picture"
            onPick={(picked) => {
              // The name follows the file until the user writes one.
              if (picked && (!name || (file && name === stickerName(file.name))))
                setName(stickerName(picked.name))
              setFile(picked)
            }}
          />
          <label>
            {t('communities.name')}
            <input
              value={name}
              maxLength={MAX_NAME}
              aria-describedby="sticker-name-hint"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p id="sticker-name-hint" className="muted emoji-hint">
            {t('communities.shownOnPointingAndRead')}
          </p>
          <button type="submit" disabled={busy}>
            {busy ? t('communities.adding') : t('communities.addSticker')}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={t('communities.aCommunityCanHaveAt2', { max })} />}
      {!loaded ? (
        <Awaited
          failed={!!notLoaded}
          again={() => void reloadStickers(communityId)}
          kind="lines"
          rows={3}
          className="compact"
        />
      ) : list.length === 0 ? (
        // An empty list says where added ones go (ADR 0095).
        <EmptyState className="compact">
          <p>{t('communities.stickersShowHere')}</p>
        </EmptyState>
      ) : (
        <ul
          className="plain-list emoji-list sticker-list"
          aria-label={t('communities.communityStickers')}
        >
          {list.map((s) => (
            <StickerRow key={s.id} communityId={communityId} sticker={s} />
          ))}
        </ul>
      )}
    </>
  )
}

function StickerRow({ communityId, sticker }: { communityId: string; sticker: Sticker }) {
  const { t } = useTranslation()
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
      setMessage(failed(e, t('communities.couldNotRenameTheSticker')))
    }
  }

  async function remove() {
    const text = t('communities.deleteTheStickerMessagesWith', { name: sticker.name })
    if (!(await confirmAction(text, t('ui.deleteIt')))) return
    try {
      await removeSticker(communityId, sticker)
    } catch (e) {
      setMessage(failed(e, t('communities.couldNotDeleteTheSticker')))
    }
  }

  return (
    <li>
      <StickerImage sticker={sticker} size={48} label={false} />
      {editing ? (
        <form className="emoji-rename" onSubmit={(e) => void rename(e)}>
          <input
            aria-label={t('communities.newNameFor2', { name: sticker.name })}
            value={name}
            maxLength={MAX_NAME}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit">{t('communities.save')}</button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setName(sticker.name)
              setEditing(false)
              setMessage(undefined)
            }}
          >
            {t('communities.cancel')}
          </button>
        </form>
      ) : (
        <span className="emoji-name">{sticker.name}</span>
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
