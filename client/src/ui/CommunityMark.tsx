// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's mark (ADR 0055): four shapes in two colours picked by its id,
 * so every community keeps its own. Decorative: its name is next to it.
 */
import { markColors } from './colors'

export function CommunityMark({ id, size = 'medium' }: { id: string; size?: 'medium' | 'large' }) {
  const [a, b] = markColors(id)
  return (
    <span className={`community-mark ${size}`} aria-hidden="true">
      <span className="q tl" style={{ background: a }} />
      <span className="q round" style={{ background: b }} />
      <span className="q round" style={{ background: b }} />
      <span className="q br" style={{ background: a }} />
    </span>
  )
}
