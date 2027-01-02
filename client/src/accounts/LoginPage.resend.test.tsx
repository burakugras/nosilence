// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { LoginPage } from './LoginPage'

let down = true
vi.mock('../api/accounts', () => ({
  signIn: () => Promise.reject(new ApiError('Confirm your email first.', 403)),
  resendConfirmation: () => (down ? Promise.reject(new Error('down')) : Promise.resolve()),
  providers: () => Promise.resolve({ google: false }),
  GOOGLE_SIGN_IN_URL: '/api/auth/google',
}))

it('a confirmation link that could not be sent again says so, and can be asked for again (ADR 0216)', async () => {
  render(<LoginPage onSignedIn={() => {}} />)
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'x' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  const again = await screen.findByRole('button', { name: 'Send the confirmation email again' })
  fireEvent.click(again)
  expect(await screen.findByText('Could not send it again.')).toBeInTheDocument()
  down = false
  fireEvent.click(again)
  expect(await screen.findByText(/a new link is on its way/)).toBeInTheDocument()
  expect(screen.queryByText('Could not send it again.')).toBeNull()
})
