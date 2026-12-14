// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's mark (ADR 0055): four shapes in its two colours, chosen by
 * the owner or picked by its id (ADR 0072). Decorative: its name is next to it.
 */
import { markColors } from './colors'

export function CommunityMark({
  id,
  color,
  size = 'medium',
}: {
  id: string
  color?: string | null
  size?: 'small' | 'medium' | 'large'
}) {
  const [a, b] = markColors(id, color)
  return (
    <span className={`community-mark ${size}`} aria-hidden="true">
      <span className="q tl" style={{ background: a }} />
      <span className="q round" style={{ background: b }} />
      <span className="q round" style={{ background: b }} />
      <span className="q br" style={{ background: a }} />
    </span>
  )
}
