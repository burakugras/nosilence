// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's mark (ADR 0055): four shapes in its two colours, chosen by
 * the owner or picked by its id (ADR 0072); or the picture the owner chose
 * (ADR 0159). Decorative: its name is next to it.
 */
import { useAvatarSrc } from './avatars'
import { markColors } from './colors'

export function CommunityMark({
  id,
  color,
  picture,
  image,
  size = 'medium',
}: {
  id: string
  color?: string | null
  /** Its picture's version, or null/undefined for none. */
  picture?: number | null
  /** The picture itself (Base64 WebP), as an invite brings it. */
  image?: string | null
  size?: 'small' | 'medium' | 'large'
}) {
  const loaded = useAvatarSrc(id, picture, 'community')
  const src = image ? `data:image/webp;base64,${image}` : loaded
  const [a, b] = markColors(id, color)
  if (src)
    return (
      <span className={`community-mark picture ${size}`} aria-hidden="true">
        <img src={src} alt="" draggable={false} />
      </span>
    )
  return (
    <span className={`community-mark ${size}`} aria-hidden="true">
      <span className="q tl" style={{ background: a }} />
      <span className="q round" style={{ background: b }} />
      <span className="q round" style={{ background: b }} />
      <span className="q br" style={{ background: a }} />
    </span>
  )
}
