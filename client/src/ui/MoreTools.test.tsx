// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MoreTools } from './MoreTools'
import { Popover } from './Popover'

let width = 900
let measure: () => void = () => {}
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(fn: () => void) {
        measure = fn
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Header() {
  const [pins, setPins] = useState<HTMLElement | null>(null)
  return (
    <header>
      <MoreTools label="More">
        <button type="button" onClick={(e) => setPins(e.currentTarget)}>
          Pins
        </button>
      </MoreTools>
      {pins && (
        <Popover anchor={pins} label="Pinned" onClose={() => setPins(null)}>
          nothing
        </Popover>
      )}
    </header>
  )
}

it('shows the tools in a row, and behind one button in a narrow header', () => {
  width = 900
  render(<Header />)
  expect(screen.getByRole('button', { name: 'Pins' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()

  width = 370
  act(() => measure())
  expect(screen.queryByRole('button', { name: 'Pins' })).toBeNull()
  const more = screen.getByRole('button', { name: 'More' })
  fireEvent.click(more)
  expect(screen.getByRole('button', { name: 'Pins' })).toHaveFocus()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(more).toHaveFocus()
})

it('gives the focus back to its button when a panel opened from it closes', () => {
  width = 370
  render(<Header />)
  const more = screen.getByRole('button', { name: 'More' })
  fireEvent.click(more)
  fireEvent.click(screen.getByRole('button', { name: 'Pins' }))
  expect(screen.queryByRole('dialog', { name: 'More' })).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Pinned' })).toBeVisible()
  // Not lost with the row that was picked.
  expect(more).toHaveFocus()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(more).toHaveFocus()
})
