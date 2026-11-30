// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { User } from '../api/accounts'
import { PrivacySection } from './PrivacySection'

const user = (over: Partial<User> = {}) =>
  ({ id: 'u1', email: 'a@x', display_name: 'Ayşe', username: 'ayse', ...over }) as User

describe('changing the username', () => {
  it('says it can change once a week', () => {
    render(<PrivacySection user={user()} onChange={() => {}} />)
    expect(screen.getByText(/You can change it once a week\./)).toBeInTheDocument()
  })

  it('after a change, says when the next one is possible and waits', () => {
    render(
      <PrivacySection
        user={user({ username_changeable_at: '2026-12-07T10:00:00Z' })}
        onChange={() => {}}
      />,
    )
    expect(screen.getByText(/You can change your username again on/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change username' })).toBeDisabled()
  })
})
