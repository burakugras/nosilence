// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { User } from '../api/accounts'
import { ProfileSection } from './ProfileSection'

const api = vi.hoisted(() => ({
  saveDisplayName: vi.fn(async (name: string) => ({ ...user, display_name: name })),
  uploadAvatar: vi.fn(),
  removeAvatar: vi.fn(),
}))
vi.mock('../api/profile', () => api)

const user = { id: 'u1', display_name: 'Burak', username: 'burak' } as User

describe('the display name (ADR 0106)', () => {
  it('saves a new name, trimmed, and tells the app', async () => {
    const onChange = vi.fn()
    render(<ProfileSection user={user} onChange={onChange} />)
    const field = screen.getByLabelText('The name others see')
    const save = screen.getByRole('button', { name: 'Save name' })
    // Nothing to save until it changes.
    expect(save).toBeDisabled()
    fireEvent.change(field, { target: { value: '  Burak U  ' } })
    expect(save).toBeEnabled()
    await act(async () => fireEvent.click(save))
    expect(api.saveDisplayName).toHaveBeenCalledWith('Burak U')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ display_name: 'Burak U' }))
    expect(
      screen.getByText('Saved. Your friends and communities see the new name.'),
    ).toBeInTheDocument()
  })

  it('a name changed on another device shows, unless one is being written (ADR 0215)', () => {
    const view = (name: string) => (
      <ProfileSection user={{ ...user, display_name: name }} onChange={() => {}} />
    )
    const { rerender } = render(view('Burak'))
    const field = screen.getByLabelText('The name others see')
    rerender(view('From the phone'))
    expect(field).toHaveValue('From the phone')
    // Or Save would bring the old one back.
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled()
    fireEvent.change(field, { target: { value: 'Mine' } })
    rerender(view('From the tablet'))
    expect(field).toHaveValue('Mine')
  })

  it('an empty name is said under the field, which takes the focus; nothing is sent', async () => {
    api.saveDisplayName.mockClear()
    render(<ProfileSection user={user} onChange={() => {}} />)
    const field = screen.getByLabelText('The name others see')
    fireEvent.change(field, { target: { value: '   ' } })
    const save = screen.getByRole('button', { name: 'Save name' })
    save.focus()
    await act(async () => fireEvent.click(save))
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveFocus()
    expect(api.saveDisplayName).not.toHaveBeenCalled()
  })
})
