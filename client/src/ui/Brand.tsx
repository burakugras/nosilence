// SPDX-License-Identifier: AGPL-3.0-only
/** The brand (ADR 0055): a wave in the accent circle, and the name. */
export function Brand({ as: Tag = 'div' }: { as?: 'div' | 'h1' }) {
  return (
    <Tag className="brand">
      <svg viewBox="0 0 30 30" className="brand-logo" aria-hidden="true">
        <circle cx="15" cy="15" r="14" />
        <path d="M8 15c1.8-3.4 3.6-3.4 5.4 0s3.6 3.4 5.4 0 3-3 4.2-1" />
      </svg>
      <span className="brand-name">nosilence</span>
    </Tag>
  )
}
