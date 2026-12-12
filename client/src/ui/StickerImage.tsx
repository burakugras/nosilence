// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { open } from '../attachments/files'
import { GifImage } from '../gifs/GifImage'
import { moves } from '../communities/stickerContext'
import type { Sticker } from '../communities/stickers'

/**
 * A community sticker's picture (ADR 0065): downloaded and decrypted once per
 * session, drawn whole inside a square of `size`. A moving one moves when
 * GIFs may (or while `active`), like a GIF.
 */
export function StickerImage({
  sticker,
  size = 160,
  label = true,
  active = false,
  square = true,
}: {
  sticker: Sticker
  size?: number
  /** False where a button around it already says its name. */
  label?: boolean
  active?: boolean
  /** False: the box is the picture's own size (in a message), not the square. */
  square?: boolean
}) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let live = true
    open(sticker.file)
      .then((link) => live && setSrc(link))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [sticker.file])
  const { width = size, height = size } = sticker.file
  const scale = Math.min(size / width, size / height)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const alt = label ? sticker.name : ''
  return (
    <span
      className="sticker"
      style={square ? { width: size, height: size } : { width: w, height: h }}
      title={label ? sticker.name : undefined}
    >
      {!src ? (
        <span
          className="sticker-loading"
          role={label ? 'img' : undefined}
          aria-label={label ? alt : undefined}
          style={{ width: w, height: h }}
        />
      ) : moves(sticker.file) ? (
        <GifImage src={src} alt={alt} width={w} height={h} active={active} mark={false} />
      ) : (
        <img src={src} alt={alt} width={w} height={h} />
      )}
    </span>
  )
}
