// SPDX-License-Identifier: AGPL-3.0-only
// Loading shapes and toasts (ADR 0070).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Skeleton } from './Skeleton'
import { Toaster } from './Toaster'
import { clearToastsForTests, toast } from './toasts'

afterEach(() => {
  vi.useRealTimers()
  act(() => clearToastsForTests())
})

describe('toasts (ADR 0070)', () => {
  it('shows a note for a few seconds, then it goes', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => void toast('Saved'))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(3600))
    expect(screen.queryByText('Saved')).toBeNull()
  })

  it('keeps at most three, never the same twice, and Dismiss closes one', () => {
    render(<Toaster />)
    act(() => {
      toast('One')
      toast('Two')
      toast('Two')
      toast('Three')
      toast('Four')
    })
    expect(screen.queryByText('One')).toBeNull()
    expect(screen.getAllByText('Two')).toHaveLength(1)
    expect(screen.getByText('Four')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
    expect(screen.queryByText('Two')).toBeNull()
  })

  it('an error is read out at once; the empty regions are not alerts', () => {
    const { container } = render(<Toaster />)
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => void toast('Could not save it.', 'error'))
    const region = container.querySelector('[aria-live="assertive"]')!
    expect(region).toHaveTextContent('Could not save it.')
  })
})

describe('loading shapes (ADR 0070)', () => {
  it('say "Loading…" once; the blocks are hidden from screen readers', () => {
    render(<Skeleton kind="messages" rows={3} label="Loading messages…" />)
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveTextContent('Loading messages…')
    const blocks = status.querySelector('.skeleton-items')!
    expect(blocks).toHaveAttribute('aria-hidden', 'true')
    expect(blocks.children).toHaveLength(3)
  })
})
