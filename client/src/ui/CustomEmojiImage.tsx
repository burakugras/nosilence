// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { open } from '../attachments/files'
import type { CustomEmoji } from '../communities/customEmoji'

/**
 * A community emoji's picture (ADR 0038): downloaded and decrypted once per
 * session, then drawn at the size of the text around it (or `size`).
 */
export function CustomEmojiImage({
  emoji,
  size,
  label = true,
}: {
  emoji: CustomEmoji
  size?: number
  /** False where a button around it already says its name. */
  label?: boolean
}) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let live = true
    open(emoji.file)
      .then((link) => live && setSrc(link))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [emoji.file])
  const style = size ? { width: size, height: size } : undefined
  const alt = label ? `:${emoji.name}:` : ''
  return src ? (
    <img className="custom-emoji" src={src} alt={alt} title={`:${emoji.name}:`} style={style} />
  ) : (
    <span
      className="custom-emoji loading"
      role={label ? 'img' : undefined}
      aria-label={label ? alt : undefined}
      style={style}
    />
  )
}
