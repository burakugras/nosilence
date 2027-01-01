// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { ConfirmPage } from './ConfirmPage'

const api = vi.hoisted(() => ({
  checkConfirmation: vi.fn(),
  confirmEmail: vi.fn(),
  signIn: vi.fn(),
}))
const keys = vi.hoisted(() => ({ afterPasswordSignIn: vi.fn(() => Promise.resolve()) }))
vi.mock('../api/accounts', () => api)
vi.mock('../keys/accountKeys', () => keys)

const account = { email: 'ayse@example.com', key_salt: 'c2FsdA==' }
const user = { id: 'a', email: account.email, display_name: 'Ayşe' }
const invalid = () => new ApiError('This link is invalid or has expired.', 422)

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  api.checkConfirmation.mockResolvedValue(account)
  api.confirmEmail.mockResolvedValue({ status: 'confirmed' })
  api.signIn.mockResolvedValue({ user, vaultKey: new Uint8Array(1), salt: account.key_salt })
})

async function open(onSignedIn?: () => void, token: string | null = 'link') {
  await act(async () => {
    render(<ConfirmPage token={token} onSignedIn={onSignedIn} />)
  })
}
async function send(password: string, button = 'Confirm and sign in') {
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: button })))
}

describe('a confirmation link asks for the password (ADR 0212)', () => {
  it('opening it confirms nothing; the password does, and signs in', async () => {
    const onSignedIn = vi.fn()
    await open(onSignedIn)
    expect(screen.getByText('ayse@example.com')).toBeInTheDocument()
    expect(screen.getByText(/If you did not create this account/)).toBeInTheDocument()
    expect(api.confirmEmail).not.toHaveBeenCalled()

    await send('')
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(api.confirmEmail).not.toHaveBeenCalled()

    await send('the one I chose')
    expect(api.confirmEmail).toHaveBeenCalledWith('link', 'the one I chose', account.key_salt)
    expect(keys.afterPasswordSignIn).toHaveBeenCalledWith(user, expect.anything(), account.key_salt)
    expect(onSignedIn).toHaveBeenCalledWith(user)
  })

  it('a wrong password says so and may be tried again', async () => {
    api.confirmEmail.mockRejectedValueOnce(
      new ApiError('Invalid', 422, { password: ['This is not the password chosen at sign-up.'] }),
    )
    const onSignedIn = vi.fn()
    await open(onSignedIn)
    await send('a guess')
    expect(screen.getByText('This is not the password chosen at sign-up.')).toBeInTheDocument()
    expect(api.signIn).not.toHaveBeenCalled()
    await send('the one I chose')
    expect(onSignedIn).toHaveBeenCalled()
  })

  it('a used link says so at once, also when it was used meanwhile', async () => {
    await open(vi.fn())
    api.confirmEmail.mockRejectedValue(invalid())
    await send('the one I chose')
    expect(screen.getByRole('alert')).toHaveTextContent('This link is invalid or has expired.')

    api.checkConfirmation.mockRejectedValue(invalid())
    await open(vi.fn(), 'old')
    expect(screen.getAllByRole('alert')).toHaveLength(2)
  })

  it('offline is not a bad link: it can be tried again', async () => {
    api.checkConfirmation.mockRejectedValueOnce(new TypeError('offline'))
    await open(vi.fn())
    expect(screen.queryByText(/invalid or has expired/)).toBeNull()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('confirmed though signing in failed: it says so, with the way to sign in', async () => {
    api.signIn.mockRejectedValue(new TypeError('offline'))
    await open(vi.fn())
    await send('the one I chose')
    expect(screen.getByRole('status')).toHaveTextContent('Your email is confirmed.')
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
  })

  it('with someone signed in here, it only confirms', async () => {
    await open()
    await send('the one I chose', 'Confirm')
    expect(api.signIn).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Your email is confirmed.')
  })
})
