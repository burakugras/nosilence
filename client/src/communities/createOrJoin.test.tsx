// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreateOrJoin } from './CreateOrJoin'
import { setCreateJoinOpen } from './createJoinStore'

const created = vi.hoisted(() =>
  vi.fn(async (name: string, _template?: string) => ({ id: 'c9', name })),
)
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
    expect(created).toHaveBeenCalledWith('Board games', 'blank')
    expect(window.location.pathname).toBe('/c/c9')
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => setCreateJoinOpen(true))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape closes it when the focus is not in the field, and goes no further', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    render(<CreateOrJoin />)
    act(() => setCreateJoinOpen(true))
    // A click on an empty part of the window took the focus.
    act(() => screen.getByRole('textbox').blur())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', behind)
  })
})

describe('Community templates (ADR 0124)', () => {
  it('a name offers the templates; arrows or a click pick one, Enter makes it', async () => {
    created.mockClear()
    render(<CreateOrJoin />)
    act(() => setCreateJoinOpen(true))
    const field = screen.getByRole('textbox', { name: /new community, or an invite link/ })
    expect(screen.queryByRole('radiogroup')).toBeNull()

    fireEvent.change(field, { target: { value: 'Squad' } })
    const group = screen.getByRole('radiogroup', { name: 'Start from' })
    const checked = () => screen.getByRole('radio', { checked: true }).textContent
    expect(checked()).toMatch(/^Blank/)

    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(checked()).toMatch(/^Gaming group/)
    fireEvent.keyDown(field, { key: 'ArrowUp' })
    fireEvent.keyDown(field, { key: 'ArrowUp' })
    expect(checked()).toMatch(/^Friends/)

    fireEvent.click(screen.getByRole('radio', { name: /Study group/ }))
    expect(checked()).toMatch(/^Study group/)
    expect(field).toHaveFocus()
    expect(group).toBeInTheDocument()

    await act(async () => fireEvent.keyDown(field, { key: 'Enter' }))
    expect(created).toHaveBeenCalledWith('Squad', 'study')
  })

  it('an invite link offers no templates', () => {
    render(<CreateOrJoin />)
    act(() => setCreateJoinOpen(true))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'https://nosilence.app/invite?token=' + 'a'.repeat(43) },
    })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})
