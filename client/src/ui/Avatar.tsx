// SPDX-License-Identifier: AGPL-3.0-only
import type { Status } from '../presence/status'
import { useAvatarSrc } from './avatars'
import { figureFor } from './colors'

/**
 * The person's profile picture (ADR 0017), or a figure in two tones of their
 * colour (ADR 0055); with a status dot if `status` is given. Decorative: the
 * name next to it says who it is.
 */
export function Avatar({
  id,
  name: _name,
  size,
  avatar,
  status,
}: {
  id: string
  name: string
  size?: 'small' | 'large'
  /** Picture version, or null/undefined for none. */
  avatar?: number | null
  status?: Status
}) {
  const src = useAvatarSrc(id, avatar)
  const figure = figureFor(id)
  return (
    <span
      className={size ? `avatar ${size}` : 'avatar'}
      style={src ? undefined : { background: figure.bg }}
      aria-hidden="true"
    >
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <svg viewBox="0 0 36 36" className="avatar-figure">
          <circle cx="18" cy="15" r="6" fill={figure.fg} />
          <path d="M7 33c2-7 6-10 11-10s9 3 11 10" fill={figure.fg} />
        </svg>
      )}
      {status && <span className={`presence ${status}`} />}
    </span>
  )
}
