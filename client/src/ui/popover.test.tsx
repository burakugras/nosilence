// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Popover } from './Popover'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('a popover is placed again when it grows, so it stays inside the window', () => {
  let resized = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  const anchor = document.createElement('button')
  document.body.append(anchor)
  anchor.getBoundingClientRect = () => ({ top: 700, bottom: 730, left: 100 }) as DOMRect
  let height = 100
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height)

  render(
    <Popover anchor={anchor} side="above" label="Emoji" onClose={() => {}}>
      <button type="button">Pick</button>
    </Popover>,
  )
  const panel = screen.getByRole('dialog', { name: 'Emoji' })
  expect(panel.style.top).toBe('594px')

  // The list inside loads and the panel grows: it moves up to stay above the anchor.
  height = 400
  resized()
  expect(panel.style.top).toBe('294px')
})
