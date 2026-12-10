// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An empty place (ADR 0055): a small mark of four shapes in the theme's
 * pattern colours above its words. It replaced the illustrations (ADR 0048),
 * which did not fit the look.
 */
import type { ReactNode } from 'react'

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={className ? `empty-state ${className}` : 'empty-state'}>
      <span className="empty-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <div className="empty-state-text">{children}</div>
    </div>
  )
}
