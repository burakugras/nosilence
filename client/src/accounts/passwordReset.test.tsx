// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { ResetPasswordPage } from './PasswordResetPages'

const api = vi.hoisted(() => ({
  checkPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  requestPasswordReset: vi.fn(),
}))
vi.mock('../api/accounts', () => api)

const invalid = () => new ApiError('This link is invalid or has expired.', 422)

beforeEach(() => Object.values(api).forEach((f) => f.mockReset()))

describe('the reset link is checked when its page opens (ADR 0107)', () => {
  it('a used or expired link says so at once, with a way to a new one', async () => {
    api.checkPasswordReset.mockRejectedValue(invalid())
    await act(async () => {
      render(<ResetPasswordPage token="old" />)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('This link is invalid or has expired.')
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    )
    expect(screen.queryByLabelText(/New password/)).toBeNull()
  })

  it('a working link shows the form; sending waits for the check', async () => {
    let ok!: () => void
    api.checkPasswordReset.mockReturnValue(new Promise<void>((r) => (ok = r)))
    api.resetPassword.mockResolvedValue({ status: 'password changed' })
    render(<ResetPasswordPage token="fresh" />)
    const send = screen.getByRole('button', { name: 'Set new password' })
    expect(send).toBeDisabled()
    await act(async () => ok())
    expect(send).toBeEnabled()
    fireEvent.change(screen.getByLabelText(/New password/), {
      target: { value: 'a brand new password' },
    })
    await act(async () => fireEvent.click(send))
    expect(api.resetPassword).toHaveBeenCalledWith('fresh', 'a brand new password')
    expect(screen.getByRole('status')).toHaveTextContent('Password changed.')
  })

  it('offline, the form still shows; a link that stopped working meanwhile says so on sending', async () => {
    api.checkPasswordReset.mockRejectedValue(new TypeError('offline'))
    api.resetPassword.mockRejectedValue(invalid())
    await act(async () => {
      render(<ResetPasswordPage token="t" />)
    })
    fireEvent.change(screen.getByLabelText(/New password/), {
      target: { value: 'a brand new password' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Set new password' })))
    expect(screen.getByRole('alert')).toHaveTextContent('This link is invalid or has expired.')
  })
})
