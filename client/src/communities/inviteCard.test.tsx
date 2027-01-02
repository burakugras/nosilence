// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { SignedOutInvite } from './InviteCard'
import { pendingInvite, rememberInvite } from './pendingInvite'

let status = 404
vi.mock('../api/communities', () => ({
  previewInvite: () => Promise.reject(new ApiError('no', status)),
}))

describe('an invite opened while signed out (ADR 0216)', () => {
  beforeEach(() => rememberInvite('token'))

  it('that no longer works says so, and is not kept', async () => {
    status = 404
    render(<SignedOutInvite token="token" />)
    await screen.findByText(/invite/i)
    expect(pendingInvite()).toBeNull()
  })

  it('is kept when the server could not be asked', async () => {
    for (status of [0, 503, 429]) {
      const { container, unmount } = render(<SignedOutInvite token="token" />)
      await new Promise((done) => setTimeout(done))
      expect(pendingInvite()).toBe('token')
      expect(container).toBeEmptyDOMElement()
      unmount()
    }
  })
})
