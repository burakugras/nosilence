// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { User } from '../api/accounts'
import { LoginPage } from './LoginPage'
import { TwoFactorPage } from './TwoFactorPage'
import { setPendingTwoFactor, usePendingTwoFactor } from './twoFactorStep'
import { seenText } from './seenText'

const user: User = { id: 'u1', email: 'a@example.com', display_name: 'A' }
const vaultKey = new Uint8Array([1, 2, 3])

const signIn = vi.fn()
vi.mock('../api/accounts', () => ({
  signIn: (...args: unknown[]) => signIn(...args),
  verifyTwoFactor: vi.fn(),
  requestTwoFactorRecovery: vi.fn(),
  finishTwoFactorRecovery: vi.fn(),
  resendConfirmation: () => Promise.resolve(),
  providers: () => Promise.resolve({ google: false }),
  GOOGLE_SIGN_IN_URL: '/api/auth/google',
}))

const afterPasswordSignIn = vi.fn()
vi.mock('../keys/accountKeys', () => ({
  afterPasswordSignIn: (...args: unknown[]) => afterPasswordSignIn(...args),
}))

function Pending() {
  const pending = usePendingTwoFactor()
  return (
    <output data-testid="pending">
      {pending ? JSON.stringify({ ...pending, keys: !!pending.keys }) : 'none'}
    </output>
  )
}

beforeEach(() => {
  signIn.mockReset()
  afterPasswordSignIn.mockReset()
  setPendingTwoFactor(null)
})

describe('signing in with two-step verification', () => {
  it('a right password with the code on waits for the code, keeping the keys', async () => {
    signIn.mockResolvedValue({ twoFactor: { ticket: 't1' }, vaultKey, salt: 's' })
    const onSignedIn = vi.fn()
    render(
      <>
        <LoginPage onSignedIn={onSignedIn} />
        <Pending />
      </>,
    )

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })))

    expect(screen.getByTestId('pending')).toHaveTextContent('{"ticket":"t1","keys":true}')
    expect(onSignedIn).not.toHaveBeenCalled()
    expect(afterPasswordSignIn).not.toHaveBeenCalled()
  })

  it('the code signs in and opens the keys from the password', async () => {
    const verify = vi.fn().mockResolvedValue(user)
    const onSignedIn = vi.fn()
    const pending = { ticket: 't1', keys: { vaultKey, salt: 's' } }
    setPendingTwoFactor(pending)
    render(<TwoFactorPage pending={pending} onSignedIn={onSignedIn} verify={verify} />)

    expect(screen.getByText(/6-digit code/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: ' 123456 ' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Verify' })))

    expect(verify).toHaveBeenCalledWith('123456', pending)
    expect(afterPasswordSignIn).toHaveBeenCalledWith(user, vaultKey, 's')
    expect(onSignedIn).toHaveBeenCalledWith(user)
  })

  it('offers a recovery code, shows a wrong code, and asks to start over when expired', async () => {
    const verify = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('That code is not right.', 401))
      .mockRejectedValueOnce(new ApiError('Sign-in expired. Start again.', 410))
    render(<TwoFactorPage pending={{}} onSignedIn={() => {}} verify={verify} />)

    fireEvent.click(screen.getByRole('button', { name: 'Use a recovery code' }))
    expect(screen.getByLabelText('Recovery code')).toBeInTheDocument()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Verify' })))
    expect(screen.getByText('Enter a recovery code.')).toBeInTheDocument()
    expect(verify).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: 'abcd-efgh' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Verify' })))
    expect(screen.getByText('That code is not right.')).toBeInTheDocument()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Verify' })))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in again' })).toBeVisible())
  })
})

describe('seenText', () => {
  const now = Date.parse('2026-12-11T12:00:00Z')
  it('says how long ago a device was used', () => {
    expect(seenText(null, now)).toBeNull()
    expect(seenText('2026-12-11T11:55:00Z', now)).toBe('Active now')
    expect(seenText('2026-12-11T11:30:00Z', now)).toBe('Active 30 minutes ago')
    expect(seenText('2026-12-11T11:00:00Z', now)).toBe('Active 1 hour ago')
    expect(seenText('2026-12-11T07:00:00Z', now)).toBe('Active 5 hours ago')
    expect(seenText('2026-12-02T12:00:00Z', now)).toMatch(/^Active .*2026/)
  })
})
