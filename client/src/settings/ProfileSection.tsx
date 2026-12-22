// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { User } from '../api/accounts'
import { ApiError } from '../api/http'
import { removeAvatar, saveDisplayName, uploadAvatar } from '../api/profile'
import { useSubmit } from '../accounts/useSubmit'
import { Field, FormMessage } from '../components/Field'
import { collect, displayNameError, MAX_NAME } from '../validation'
import { setMyProfile, useMyProfile } from '../presence/myProfile'
import { Avatar, FigureBand } from '../ui/Avatar'
import { drawCrop, placement, renderAvatar, type Crop } from '../ui/avatarImage'

const FRAME = 200
const MAX_FILE = 20 * 1024 * 1024

type Photo = { bitmap: ImageBitmap; crop: Crop }

/**
 * Profile picture (ADR 0017): choose a photo, place it in the circle, save.
 * The display name below it (ADR 0106).
 */
export function ProfileSection({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const profile = useMyProfile()
  const [photo, setPhoto] = useState<Photo>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  function done(updated: User) {
    setMyProfile(updated)
    onChange(updated)
    setPhoto(undefined)
  }

  async function choose(f: File | undefined) {
    setError(undefined)
    if (!f) return
    if (!f.type.startsWith('image/')) return setError(t('settings.profile.chooseAPictureFile'))
    if (f.size > MAX_FILE) return setError(t('settings.profile.thisFileIsTooLarge'))
    try {
      setPhoto({ bitmap: await createImageBitmap(f), crop: { zoom: 1, x: 0, y: 0 } })
    } catch {
      setError(t('settings.profile.thisPictureCouldNotBe'))
    }
  }

  async function save() {
    if (!photo) return
    setBusy(true)
    setError(undefined)
    try {
      done(await uploadAvatar(await renderAvatar(photo.bitmap, photo.crop, FRAME)))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.profile.couldNotSaveThePicture'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError(undefined)
    try {
      done(await removeAvatar())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('settings.profile.couldNotRemoveThePicture'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2>{t('settings.profile.profile')}</h2>
      <p className="muted">{t('settings.profile.yourPictureIsSeenBy')}</p>
      {photo ? (
        <CropBox photo={photo} onCrop={(crop) => setPhoto({ ...photo, crop })} />
      ) : (
        /* How others see the user (ADR 0068): their colours, picture and names. */
        <figure className="profile-card" aria-label={t('settings.profile.howOthersSeeYou')}>
          <FigureBand id={user.id} className="profile-card-banner" />
          <Avatar id={user.id} name={user.display_name} avatar={profile.avatar} size="large" />
          <figcaption>
            <strong>{user.display_name}</strong>
            {user.username && <span className="muted">@{user.username}</span>}
            {profile.status_text && (
              <span className="profile-card-status">{profile.status_text}</span>
            )}
          </figcaption>
        </figure>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void choose(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <div className="row-buttons">
        {photo ? (
          <>
            <button type="button" disabled={busy} onClick={() => void save()}>
              {t('settings.profile.savePicture')}
            </button>
            <button type="button" className="secondary" onClick={() => setPhoto(undefined)}>
              {t('settings.profile.cancel')}
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => file.current?.click()}>
              {profile.avatar
                ? t('settings.profile.changePicture')
                : t('settings.profile.chooseAPicture')}
            </button>
            {profile.avatar && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void remove()}
              >
                {t('settings.profile.removePicture')}
              </button>
            )}
          </>
        )}
      </div>
      <FormMessage text={error} />
      <DisplayNameForm user={user} onChange={onChange} />
    </>
  )
}

/** The name others see (ADR 0106); the @username is changed elsewhere. */
function DisplayNameForm({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(user.display_name)
  const [saved, setSaved] = useState(false)
  const { busy, errors, message, run } = useSubmit()
  const unchanged = name.trim() === user.display_name

  function submit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    void run(collect({ display_name: displayNameError(name) }), async () => {
      const updated = await saveDisplayName(name.trim())
      setMyProfile(updated)
      onChange(updated)
      setName(updated.display_name)
      setSaved(true)
    })
  }

  return (
    <form className="stack-form display-name-form" onSubmit={submit} noValidate>
      <h3>{t('settings.profile.displayName')}</h3>
      <Field
        label={t('settings.profile.theNameOthersSee')}
        value={name}
        maxLength={MAX_NAME}
        autoComplete="nickname"
        onChange={(e) => {
          setName(e.target.value)
          setSaved(false)
        }}
        error={errors.display_name}
      />
      <div className="row-buttons">
        <button type="submit" disabled={busy || unchanged}>
          {busy ? t('settings.profile.saving') : t('settings.profile.saveName')}
        </button>
      </div>
      {/* One line for both: an error or the saved note, in the same place. */}
      <FormMessage
        text={message ?? (saved ? t('settings.profile.nameSaved') : undefined)}
        kind={message ? 'error' : 'info'}
      />
    </form>
  )
}

/** The photo in a round frame: drag or use the arrow keys to move it, the slider to zoom. */
function CropBox({ photo, onCrop }: { photo: Photo; onCrop: (crop: Crop) => void }) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null)
  const { bitmap, crop } = photo

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawCrop(ctx, bitmap, FRAME, crop)
  }, [bitmap, crop])

  // Keeps the photo covering the frame.
  const set = (next: Crop) => {
    const p = placement(bitmap.width, bitmap.height, FRAME, next)
    onCrop({ zoom: next.zoom, x: p.x, y: p.y })
  }

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, crop }
  }
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d) return
    set({ ...d.crop, x: d.crop.x + e.clientX - d.x, y: d.crop.y + e.clientY - d.y })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 20 : 5
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    set({ ...crop, x: crop.x + move[0], y: crop.y + move[1] })
  }

  return (
    <div className="crop-box">
      <canvas
        ref={canvas}
        width={FRAME}
        height={FRAME}
        tabIndex={0}
        role="img"
        aria-label={t('settings.profile.yourNewPictureDragIt')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={onKeyDown}
      />
      <label>
        <span>{t('settings.profile.zoom')}</span>
        <input
          type="range"
          min={1}
          max={3}
          step={0.05}
          value={crop.zoom}
          onChange={(e) => set({ ...crop, zoom: Number(e.target.value) })}
        />
      </label>
    </div>
  )
}
