// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ToolSheet } from './ToolSheet'

const on = vi.hoisted(() => ({ phone: true }))
vi.mock('./phone', () => ({ usePhone: () => on.phone }))

const pinned = vi.fn()
const tools = (
  <ToolSheet label="More">
    <button type="button" aria-label="Pinned" onClick={pinned} />
    <form role="search">
      <button type="button" aria-label="Clear" />
    </form>
  </ToolSheet>
)

beforeEach(() => {
  on.phone = true
  pinned.mockClear()
})

it('shows the buttons themselves away from a phone', () => {
  on.phone = false
  render(tools)
  expect(screen.getByRole('button', { name: 'Pinned' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
})

it('opens them as a list on a phone, and closes when one is picked', () => {
  render(tools)
  expect(screen.queryByRole('button', { name: 'Pinned' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  expect(screen.getByRole('dialog', { name: 'More' })).toHaveFocus()
  // The search field's own button is not a choice.
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  fireEvent.click(screen.getByRole('button', { name: 'Pinned' }))
  expect(pinned).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('closes on Escape and on a touch outside, and gives the focus back', () => {
  render(tools)
  const more = screen.getByRole('button', { name: 'More' })
  fireEvent.click(more)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(more).toHaveFocus()
  fireEvent.click(more)
  fireEvent.click(document.querySelector('.sheet-backdrop')!)
  expect(screen.queryByRole('dialog')).toBeNull()
})
