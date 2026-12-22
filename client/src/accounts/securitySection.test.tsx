// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { User } from '../api/accounts'
import { SecuritySection } from './SecuritySection'

const api = vi.hoisted(() => ({
  twoFactorStatus: vi.fn(),
  beginTwoFactorSetup: vi.fn(),
  enableTwoFactor: vi.fn(),
  disableTwoFactor: vi.fn(),
  newRecoveryCodes: vi.fn(),
  listSessions: vi.fn(),
  signOutSession: vi.fn(),
  signOutOtherSessions: vi.fn(),
}))
vi.mock('../api/accountSecurity', () => api)
const password = vi.hoisted(() => ({
  changePassword: vi.fn(),
  afterPasswordChange: vi.fn(async () => {}),
}))
vi.mock('../api/accounts', () => ({ changePassword: password.changePassword }))
vi.mock('../keys/accountKeys', () => ({ afterPasswordChange: password.afterPasswordChange }))

const sessions = [
  {
    id: 's1',
    device: 'Firefox on Windows',
    signed_in_at: '2026-12-01T10:00:00Z',
    last_seen_at: new Date().toISOString(),
    current: true,
  },
  {
    id: 's2',
    device: 'Nosilence app on Windows',
    signed_in_at: '2026-12-05T10:00:00Z',
    last_seen_at: new Date(Date.now() - 30 * 60_000).toISOString(),
    current: false,
  },
]

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  api.listSessions.mockResolvedValue(sessions)
})

const withPassword = { id: 'u1', key_salt: 'old-salt' } as User

async function renderSection(user = { id: 'u1', key_salt: null } as User, onChange = vi.fn()) {
  await act(async () => {
    render(<SecuritySection user={user} onChange={onChange} />)
  })
}

describe('a new password (ADR 0107)', () => {
  beforeEach(() => {
    api.twoFactorStatus.mockResolvedValue({ enabled: false, recovery_codes_left: 0 })
    password.changePassword.mockReset()
    password.afterPasswordChange.mockClear()
  })

  it('an account without a password (Google) has no password form', async () => {
    await renderSection()
    expect(screen.queryByLabelText('Current password')).toBeNull()
  })

  it('checks both fields first, then changes it and reseals the keys', async () => {
    const onChange = vi.fn()
    password.changePassword.mockResolvedValue({
      signedOut: 1,
      key_salt: 'new-salt',
      vaultKey: new Uint8Array([1]),
    })
    await renderSection(withPassword, onChange)
    const change = screen.getByRole('button', { name: 'Change password' })
    change.focus()
    await act(async () => fireEvent.click(change))
    const current = screen.getByLabelText('Current password')
    expect(current).toHaveAttribute('aria-invalid', 'true')
    expect(current).toHaveFocus()
    expect(screen.getByText('Enter your current password.')).toBeInTheDocument()

    fireEvent.change(current, { target: { value: 'the same old password' } })
    const next = screen.getByLabelText('New password (at least 12 characters)')
    fireEvent.change(next, { target: { value: 'the same old password' } })
    await act(async () => fireEvent.click(change))
    expect(
      screen.getByText('Choose a password different from the current one.'),
    ).toBeInTheDocument()
    expect(password.changePassword).not.toHaveBeenCalled()

    fireEvent.change(next, { target: { value: 'a much newer password' } })
    await act(async () => fireEvent.click(change))
    expect(password.changePassword).toHaveBeenCalledWith(
      'old-salt',
      'the same old password',
      'a much newer password',
    )
    expect(onChange).toHaveBeenCalledWith({ id: 'u1', key_salt: 'new-salt' })
    expect(password.afterPasswordChange).toHaveBeenCalledWith(
      { id: 'u1', key_salt: 'new-salt' },
      new Uint8Array([1]),
      'new-salt',
    )
    expect(
      screen.getByText('Password changed. Your other device was signed out.'),
    ).toBeInTheDocument()
    expect(current).toHaveValue('')
    // The devices list is read again.
    expect(api.listSessions).toHaveBeenCalledTimes(2)
  })

  it('a wrong current password is said under its field', async () => {
    password.changePassword.mockRejectedValue(
      new ApiError('That is not your current password.', 422, {
        current_password: ['That is not your current password.'],
      }),
    )
    await renderSection(withPassword)
    fireEvent.change(screen.getByLabelText('Current password'), {
      target: { value: 'not the password' },
    })
    fireEvent.change(screen.getByLabelText('New password (at least 12 characters)'), {
      target: { value: 'a much newer password' },
    })
    const change = screen.getByRole('button', { name: 'Change password' })
    change.focus()
    await act(async () => fireEvent.click(change))
    expect(screen.getByLabelText('Current password')).toHaveFocus()
    expect(screen.getByText('That is not your current password.')).toBeInTheDocument()
    expect(screen.queryByRole('alert', { name: /That is not/ })).toBeNull()
  })
})

describe('two-step verification settings', () => {
  it('turns on with a QR code and a first code, then shows the recovery codes once', async () => {
    api.twoFactorStatus.mockResolvedValue({ enabled: false, recovery_codes_left: 0 })
    api.beginTwoFactorSetup.mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      uri: 'otpauth://totp/Nosilence:a%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      setup: 'sealed',
    })
    api.enableTwoFactor
      .mockRejectedValueOnce(new ApiError('That code is not right.', 401))
      .mockResolvedValueOnce({
        enabled: true,
        recovery_codes_left: 10,
        recovery_codes: ['aaaa-bbbb', 'cccc-dddd'],
      })
    await renderSection()

    const block = screen.getByRole('group', { name: 'Two-step verification' })
    expect(within(block).getByText('Off')).toBeInTheDocument()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Turn on two-step verification' })),
    )

    expect(screen.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
    expect(screen.getByLabelText('Setup key')).toHaveTextContent('JBSW Y3DP EHPK 3PXP')

    fireEvent.change(screen.getByLabelText('Code from the app'), { target: { value: '000000' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn on' })))
    expect(screen.getByText('That code is not right.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Code from the app'), { target: { value: '123456' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn on' })))
    expect(api.enableTwoFactor).toHaveBeenLastCalledWith('sealed', '123456')

    const codes = screen.getByRole('list', { name: 'Recovery codes' })
    expect(
      within(codes)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['aaaa-bbbb', 'cccc-dddd'])
    expect(within(block).getByText('On')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'I saved them' }))
    expect(screen.queryByRole('list', { name: 'Recovery codes' })).toBeNull()
    expect(screen.getByText('10 recovery codes left.')).toBeInTheDocument()
  })

  it('turning off asks for a code', async () => {
    api.twoFactorStatus.mockResolvedValue({ enabled: true, recovery_codes_left: 1 })
    api.disableTwoFactor.mockResolvedValue({ enabled: false, recovery_codes_left: 0 })
    await renderSection()

    expect(screen.getByText('1 recovery code left.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'aaaa-bbbb' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn off' })))

    expect(api.disableTwoFactor).toHaveBeenCalledWith('aaaa-bbbb')
    expect(screen.getByRole('button', { name: 'Turn on two-step verification' })).toBeVisible()
  })
})

describe('signed-in devices', () => {
  it('lists devices, marks this one, and signs another out', async () => {
    api.twoFactorStatus.mockResolvedValue({ enabled: false, recovery_codes_left: 0 })
    api.signOutSession.mockResolvedValue(undefined)
    await renderSection()

    const list = screen.getByRole('group', { name: 'Signed-in devices' })
    expect(within(list).getByText('This device')).toBeInTheDocument()
    expect(within(list).getByText(/Active 30 minutes ago/)).toBeInTheDocument()
    // This device signs out from Account > Sign out, not here.
    expect(screen.queryByRole('button', { name: 'Sign out Firefox on Windows' })).toBeNull()

    api.listSessions.mockResolvedValue([sessions[0]])
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Sign out Nosilence app on Windows' })),
    )
    expect(api.signOutSession).toHaveBeenCalledWith('s2')
    expect(screen.queryByText('Nosilence app on Windows')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign out all other devices' })).toBeNull()
  })
})
