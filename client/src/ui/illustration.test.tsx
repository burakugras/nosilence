// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Backdrop, EmptyState, Illustration } from './Illustration'

describe('illustrations (ADR 0048)', () => {
  it('are decorative line drawings in the text colour', () => {
    const { container } = render(<Illustration scene="hello" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('stroke', 'currentColor')
    expect(svg).toHaveAttribute('data-scene', 'hello')
  })

  it('an empty state shows its words with the drawing; the backdrop is the meadow', () => {
    const { container } = render(
      <>
        <EmptyState scene="letters" className="small">
          <p>No requests waiting.</p>
        </EmptyState>
        <Backdrop />
      </>,
    )
    expect(screen.getByText('No requests waiting.')).toBeInTheDocument()
    expect(container.querySelector('.empty-state.small svg[data-scene="letters"]')).not.toBeNull()
    expect(container.querySelector('svg.backdrop[data-scene="meadow"]')).not.toBeNull()
  })
})
