// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Places } from '../api/places'
import { Toaster } from '../ui/Toaster'
import { QuickSwitcher } from './QuickSwitcher'
import { setSwitcherOpen } from './switcherStore'

const api = vi.hoisted(() => ({ resolve: (() => {}) as (value: unknown) => void }))
vi.mock('../api/places', () => ({
  listPlaces: () => new Promise((resolve) => (api.resolve = resolve)),
}))
vi.mock('../api/social', () => ({
  listFriends: () => Promise.resolve({ friends: [{ id: 'f1', display_name: 'Zeki' }] }),
}))
vi.mock('../api/conversations', async (original) => ({
  ...(await original<typeof import('../api/conversations')>()),
  openDirect: () => Promise.reject(new Error('down')),
}))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate,
}))

const places: Places = {
  communities: [{ id: 'c1', name: 'Crew' }],
  channels: [
    { id: 'ch1', name: 'general', kind: 'text', community_id: 'c1', unread: 0, mentions: 0 },
    { id: 'ch2', name: 'games', kind: 'text', community_id: 'c1', unread: 0, mentions: 0 },
  ],
}

// jsdom does not scroll.
Element.prototype.scrollIntoView = () => {}

afterEach(() => {
  act(() => setSwitcherOpen(false))
  navigate.mockClear()
})

describe('the quick switcher at once (ADR 0136)', () => {
  it('keys pressed before the list has come are done once it has', async () => {
    render(<QuickSwitcher currentUserId="me" />)
    act(() => setSwitcherOpen(true))
    const box = screen.getByRole('combobox', { name: 'Where to?' })
    expect(document.activeElement).toBe(box)

    fireEvent.change(box, { target: { value: 'ga' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(navigate).not.toHaveBeenCalled()

    await act(async () => api.resolve(places))
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining('ch2'))
  })
})

describe('a friend who cannot be written to (ADR 0216)', () => {
  it('is said: the switcher is closed, and nothing else would be seen', async () => {
    render(
      <>
        <QuickSwitcher currentUserId="me" />
        <Toaster />
      </>,
    )
    act(() => setSwitcherOpen(true))
    const box = screen.getByRole('combobox', { name: 'Where to?' })
    fireEvent.change(box, { target: { value: 'zeki' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    await act(async () => api.resolve(places))
    expect(await screen.findByText('Could not open the conversation.')).toBeInTheDocument()
    expect(navigate).not.toHaveBeenCalled()
  })
})
