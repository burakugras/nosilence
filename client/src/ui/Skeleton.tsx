// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shape of what is loading (ADR 0070): grey blocks where the content will
 * be, with a slow sheen, instead of a "Loading…" line. Screen readers hear
 * "Loading…" once; the blocks are hidden from them.
 */

type Kind = 'messages' | 'people' | 'cards' | 'lines'

// Fixed widths, so the blocks look like text without changing on each draw.
const WIDTHS = [72, 46, 88, 58, 66, 38, 80, 52]

export function Skeleton({
  kind,
  rows = kind === 'messages' ? 6 : kind === 'cards' ? 3 : 5,
  label = 'Loading…',
  className,
}: {
  kind: Kind
  rows?: number
  label?: string
  className?: string
}) {
  const items = Array.from({ length: rows }, (_, i) => i)
  return (
    <div
      className={className ? `skeleton ${kind} ${className}` : `skeleton ${kind}`}
      role="status"
      aria-busy="true"
    >
      <span className="visually-hidden">{label}</span>
      <div aria-hidden="true" className="skeleton-items">
        {items.map((i) => (
          <div key={i} className="skeleton-item">
            {kind !== 'lines' && <span className="skeleton-dot" />}
            <span className="skeleton-text">
              <span className="skeleton-bar" style={{ width: `${WIDTHS[i % 8] / 2.5}%` }} />
              {kind !== 'people' && (
                <span className="skeleton-bar" style={{ width: `${WIDTHS[(i + 3) % 8]}%` }} />
              )}
              {kind === 'cards' && (
                <span className="skeleton-bar" style={{ width: `${WIDTHS[(i + 5) % 8]}%` }} />
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
