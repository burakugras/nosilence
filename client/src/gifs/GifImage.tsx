// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { useGifsMove } from './play'

// The first frame of each GIF shown still, made once per local link.
const stills = new Map<string, Promise<string | undefined>>()

function stillOf(src: string) {
  let still = stills.get(src)
  if (!still) {
    still = (async () => {
      if (typeof createImageBitmap !== 'function') return undefined
      const bitmap = await createImageBitmap(await (await fetch(src)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      bitmap.close()
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      return png ? URL.createObjectURL(png) : undefined
    })().catch(() => undefined)
    stills.set(src, still)
  }
  return still
}

/**
 * A GIF (ADR 0042) that moves when GIFs may, and otherwise stands still with
 * a "GIF" mark until pointed at or focused (`active`, from its container).
 */
export function GifImage({
  src,
  alt,
  width,
  height,
  active = false,
  mark = true,
}: {
  src: string
  alt: string
  width?: number
  height?: number
  active?: boolean
  /** The "GIF" mark on the still frame (stickers go without, ADR 0065). */
  mark?: boolean
}) {
  const { t } = useTranslation()
  const moves = useGifsMove() || active
  const [still, setStill] = useState<{ src: string; still?: string }>()
  useEffect(() => {
    if (moves) return
    let live = true
    void stillOf(src).then((s) => live && setStill({ src, still: s }))
    return () => {
      live = false
    }
  }, [src, moves])
  if (moves) return <img src={src} alt={alt} width={width} height={height} />
  const shown = still?.src === src ? still.still : undefined
  return (
    <>
      {shown ? (
        <img className="gif-still" src={shown} alt={alt} width={width} height={height} />
      ) : (
        <span className="gif-still" role="img" aria-label={alt} style={{ width, height }} />
      )}
      {mark && (
        <span className="gif-mark" aria-hidden="true">
          {t('gifs.gif')}
        </span>
      )}
    </>
  )
}
