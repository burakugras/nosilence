// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreateOrJoin } from './CreateOrJoin'
import { setCreateJoinOpen } from './createJoinStore'

const created = vi.hoisted(() => vi.fn(async (name: string) => ({ id: 'c9', name })))
vi.mock('../api/communities', () => ({ createCommunity: created }))
vi.mock('./communityList', () => ({ refreshCommunities: vi.fn(async () => {}) }))

afterEach(() => act(() => setCreateJoinOpen(false)))

describe('Create or join (ADR 0057)', () => {
  it('a name makes a community and opens it; Escape closes', async () => {
    render(<CreateOrJoin />)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => setCreateJoinOpen(true))
    const field = screen.getByRole('textbox', { name: /new community, or an invite link/ })
    expect(field).toHaveFocus()

    fireEvent.change(field, { target: { value: 'Board '.repeat(10) } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(created).not.toHaveBeenCalled()

    // One long word is a name, not an invite code.
    fireEvent.change(field, { target: { value: 'BoardGamesClub2026' } })
    expect(screen.getByText('Create “BoardGamesClub2026”')).toBeInTheDocument()

    fireEvent.change(field, { target: { value: '  Board games ' } })
    await act(async () => fireEvent.keyDown(field, { key: 'Enter' }))
    expect(created).toHaveBeenCalledWith('Board games')
    expect(window.location.pathname).toBe('/c/c9')
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => setCreateJoinOpen(true))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
