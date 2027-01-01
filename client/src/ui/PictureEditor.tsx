// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { drawCrop, placement, renderAvatar, type Crop } from './avatarImage'
import { Slider } from './Slider'

const FRAME = 200
const MAX_FILE = 20 * 1024 * 1024

type Photo = { bitmap: ImageBitmap; crop: Crop }

/**
 * Choosing a picture (ADR 0017): a photo is placed in a frame and saved as a
 * small WebP. For a person's picture (round) and a community's (square, ADR
 * 0159). `children` shows how it looks now.
 */
export function PictureEditor({
  has,
  square,
  onSave,
  onRemove,
  children,
}: {
  /** There is a picture already: it can be changed or removed. */
  has: boolean
  square?: boolean
  onSave: (webpBase64: string) => Promise<void>
  onRemove: () => Promise<void>
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [photo, setPhoto] = useState<Photo>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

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
      await onSave(await renderAvatar(photo.bitmap, photo.crop, FRAME))
      setPhoto(undefined)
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
      await onRemove()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('settings.profile.couldNotRemoveThePicture'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {photo ? (
        <CropBox photo={photo} square={square} onCrop={(crop) => setPhoto({ ...photo, crop })} />
      ) : (
        children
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
              {has ? t('settings.profile.changePicture') : t('settings.profile.chooseAPicture')}
            </button>
            {has && (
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
      <FormMessage text={error} reserve={!square} />
    </>
  )
}

/** The photo in its frame: drag or use the arrow keys to move it, the slider to zoom. */
function CropBox({
  photo,
  square,
  onCrop,
}: {
  photo: Photo
  square?: boolean
  onCrop: (crop: Crop) => void
}) {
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
    <div className={square ? 'crop-box square' : 'crop-box'}>
      <canvas
        ref={canvas}
        width={FRAME}
        height={FRAME}
        tabIndex={0}
        role="img"
        aria-label={t(
          square
            ? 'settings.profile.newPictureInTheSquare'
            : 'settings.profile.yourNewPictureDragIt',
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={onKeyDown}
      />
      <label>
        <span>{t('settings.profile.zoom')}</span>
        <Slider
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
