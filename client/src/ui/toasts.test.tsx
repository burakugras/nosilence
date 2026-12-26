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

  it('sits over the composer area, and over what opens above it (ADR 0152)', () => {
    const area = document.createElement('div')
    area.className = 'composer-area'
    document.body.append(area)
    const top = vi.spyOn(area, 'getBoundingClientRect')
    try {
      // A plain composer: the usual place.
      top.mockReturnValue({ top: window.innerHeight - 100 } as DOMRect)
      const { container } = render(<Toaster />)
      act(() => void toast('Scheduled'))
      const toaster = container.querySelector<HTMLElement>('.toaster')!
      expect(toaster.style.bottom).toBe('136px')
      act(() => clearToastsForTests())
      // The scheduled messages open over it: the toast goes above them.
      top.mockReturnValue({ top: window.innerHeight - 240 } as DOMRect)
      act(() => void toast('Scheduled'))
      expect(toaster.style.bottom).toBe('252px')
    } finally {
      area.remove()
    }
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
