// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmptyState } from './EmptyState'

describe('an empty place', () => {
  it('shows its words under a decorative mark, no drawing (ADR 0055)', () => {
    const { container } = render(
      <EmptyState className="small">
        <p>Nothing here yet.</p>
      </EmptyState>,
    )
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument()
    expect(container.querySelector('.empty-state.small .empty-mark')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(container.querySelector('svg')).toBeNull()
  })
})
