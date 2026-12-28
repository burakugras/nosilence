// SPDX-License-Identifier: AGPL-3.0-only
// The card's pattern, colour and words about oneself (ADR 0160).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../api/accounts'
import { setMyProfile } from '../presence/myProfile'
import { BioForm } from './BioForm'
import { LookSetting } from './LookSetting'

const api = vi.hoisted(() => ({ saveLook: vi.fn(), saveBio: vi.fn(), fetchAbout: vi.fn() }))
vi.mock('../api/profile', () => api)

const user = { id: 'u1', email: 'a@b.c', display_name: 'Ada' } as User
const saved = (fields: Partial<User>) => Promise.resolve({ ...user, ...fields })

beforeEach(() => {
  vi.clearAllMocks()
  act(() => setMyProfile(user))
})

describe('LookSetting', () => {
  it('saves a pattern with the colour as it is, and goes back to the automatic ones', async () => {
    api.saveLook.mockImplementation((look: string | null) => saved({ look }))
    render(<LookSetting user={user} onSaved={setMyProfile} />)
    expect(screen.queryByRole('button', { name: /automatic/ })).toBeNull()
    await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Mint' })))
    await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Half moon' })))
    expect(api.saveLook).toHaveBeenLastCalledWith('moon.mint')
    expect(screen.getByRole('radio', { name: 'Half moon' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Mint' })).toBeChecked()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /automatic/ })))
    expect(api.saveLook).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('button', { name: /automatic/ })).toBeNull()
  })

  it('says so when it could not be saved, and shows what stands', async () => {
    api.saveLook.mockRejectedValue(new Error('offline'))
    render(<LookSetting user={{ ...user, id: 'u1' }} onSaved={setMyProfile} />)
    const before = screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)
    const off = screen.getAllByRole('radio').find((r) => !(r as HTMLInputElement).checked)!
    await act(async () => fireEvent.click(off))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save it')
    expect(screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual(before)
  })
})

describe('BioForm', () => {
  it('counts characters, holds back what is too long, and saves', async () => {
    api.saveBio.mockImplementation((bio: string) => saved({ bio: bio.trim() }))
    render(<BioForm onSaved={setMyProfile} />)
    const box = screen.getByRole('textbox', { name: 'About me' })
    const save = screen.getByRole('button', { name: 'Save about me' })
    expect(save).toBeDisabled()
    fireEvent.change(box, { target: { value: '🎸'.repeat(190) } })
    expect(screen.getByText('0 characters left')).toBeInTheDocument()
    expect(save).toBeEnabled()
    fireEvent.change(box, { target: { value: 'a'.repeat(191) } })
    expect(save).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('At most 190 characters')
    fireEvent.change(box, { target: { value: '1\n2\n3\n4\n5\n6\n7' } })
    expect(screen.getByRole('alert')).toHaveTextContent('At most 6 lines')
    fireEvent.change(box, { target: { value: ' Guitar. ' } })
    await act(async () => fireEvent.click(save))
    expect(api.saveBio).toHaveBeenCalledWith(' Guitar. ')
    expect(box).toHaveValue('Guitar.')
    expect(screen.getByText('Saved. It is on your card.')).toBeInTheDocument()
  })
})
