// SPDX-License-Identifier: AGPL-3.0-only
import type { Status } from '../presence/status'
import { useAvatarSrc } from './avatars'
import { colorFor } from './colors'

/**
 * The person's profile picture (ADR 0017), or the first letter of the name on a
 * colour; with a status dot if `status` is given. Decorative: the name next to
 * it says who it is.
 */
export function Avatar({
  id,
  name,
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
  const letter = [...(name.trim() || '?')][0].toLocaleUpperCase()
  return (
    <span
      className={size ? `avatar ${size}` : 'avatar'}
      style={src ? undefined : { background: colorFor(id) }}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" draggable={false} /> : letter}
      {status && <span className={`presence ${status}`} />}
    </span>
  )
}
