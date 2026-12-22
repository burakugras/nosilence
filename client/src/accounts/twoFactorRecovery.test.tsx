// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { User } from '../api/accounts'
import { TwoFactorPage } from './TwoFactorPage'
import { CancelTwoFactorRecoveryPage, ConfirmTwoFactorRecoveryPage } from './TwoFactorRecoveryPages'
import { TwoFactorRecoveryNotice } from './TwoFactorRecoveryNotice'
import { SecuritySection } from './SecuritySection'

// Lost authenticator and recovery codes (ADR 0062).

const user: User = { id: 'u1', email: 'a@example.com', display_name: 'A' }
const keys = { vaultKey: new Uint8Array([1]), salt: 's' }
const later = new Date(Date.now() + 2 * 86_400_000).toISOString()
const past = new Date(Date.now() - 60_000).toISOString()

const accounts = vi.hoisted(() => ({
  verifyTwoFactor: vi.fn(),
  requestTwoFactorRecovery: vi.fn(),
  finishTwoFactorRecovery: vi.fn(),
  confirmTwoFactorRecovery: vi.fn(),
  cancelTwoFactorRecoveryByLink: vi.fn(),
}))
vi.mock('../api/accounts', () => accounts)

const security = vi.hoisted(() => ({
  twoFactorStatus: vi.fn(),
  cancelTwoFactorRecovery: vi.fn(),
  listSessions: vi.fn(),
  beginTwoFactorSetup: vi.fn(),
  enableTwoFactor: vi.fn(),
  disableTwoFactor: vi.fn(),
  newRecoveryCodes: vi.fn(),
  signOutSession: vi.fn(),
  signOutOtherSessions: vi.fn(),
}))
vi.mock('../api/accountSecurity', () => security)

// The user's live topic: the tests send its events.
const live = vi.hoisted(() => ({ handlers: new Set<(e: string, p: unknown) => void>() }))
vi.mock('../gateway/userLive', async () => {
  const { useEffect, useRef } = await import('react')
  return {
    useUserEvents: (handler: (e: string, p: unknown) => void) => {
      const latest = useRef(handler)
      useEffect(() => {
        latest.current = handler
      })
      useEffect(() => {
        const h = (e: string, p: unknown) => latest.current(e, p)
        live.handlers.add(h)
        return () => void live.handlers.delete(h)
      }, [])
    },
  }
})
const emit = (event: string, payload: unknown) =>
  act(() => live.handlers.forEach((h) => h(event, payload)))

const afterPasswordSignIn = vi.fn()
vi.mock('../keys/accountKeys', () => ({
  afterPasswordSignIn: (...args: unknown[]) => afterPasswordSignIn(...args),
}))

const openUserSettings = vi.fn()
vi.mock('../settings/settingsDialog', () => ({
  openUserSettings: (...args: unknown[]) => openUserSettings(...args),
}))

beforeEach(() => {
  Object.values(accounts).forEach((f) => f.mockReset())
  Object.values(security).forEach((f) => f.mockReset())
  afterPasswordSignIn.mockReset()
  openUserSettings.mockReset()
  security.listSessions.mockResolvedValue([])
})

const click = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })))

describe('the code step', () => {
  it('lost both: explains the wait and emails the link', async () => {
    accounts.requestTwoFactorRecovery.mockResolvedValue({ status: 'sent' })
    render(<TwoFactorPage pending={{ ticket: 't1' }} onSignedIn={vi.fn()} />)

    await click('Lost both?')
    expect(screen.getByRole('heading', { name: 'Lost your authenticator?' })).toBeTruthy()
    expect(screen.getByText(/3-day wait/)).toBeTruthy()

    await click('Email me a link')
    expect(accounts.requestTwoFactorRecovery).toHaveBeenCalledWith({ ticket: 't1' })
    expect(screen.getByRole('status')).toHaveTextContent('Check your email')

    await click('Back to the code')
    expect(screen.getByLabelText('Code')).toBeTruthy()
  })

  it('a waiting request is shown with its time; the code form stays', async () => {
    render(<TwoFactorPage pending={{ ticket: 't1', recovery_at: later }} onSignedIn={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('A request to turn off two-step')
    expect(screen.queryByRole('button', { name: 'Turn it off and sign in' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lost both?' })).toBeNull()
    expect(screen.getByLabelText('Code')).toBeTruthy()
  })

  it('asking again while it waits shows the waiting request', async () => {
    accounts.requestTwoFactorRecovery.mockResolvedValue({ status: 'waiting', recovery_at: past })
    render(<TwoFactorPage pending={{}} onSignedIn={vi.fn()} />)
    await click('Lost both?')
    await click('Email me a link')
    expect(screen.getByRole('button', { name: 'Turn it off and sign in' })).toBeTruthy()
  })

  it('once the wait is over, turns it off, signs in and opens the keys', async () => {
    accounts.finishTwoFactorRecovery.mockResolvedValue(user)
    const onSignedIn = vi.fn()
    render(
      <TwoFactorPage pending={{ ticket: 't1', recovery_at: past, keys }} onSignedIn={onSignedIn} />,
    )

    await click('Turn it off and sign in')
    expect(accounts.finishTwoFactorRecovery).toHaveBeenCalledWith(
      expect.objectContaining({ ticket: 't1' }),
    )
    expect(afterPasswordSignIn).toHaveBeenCalledWith(user, keys.vaultKey, 's')
    expect(onSignedIn).toHaveBeenCalledWith(user)
  })
})

describe('the email links', () => {
  it('the first link starts the wait only when asked', async () => {
    accounts.confirmTwoFactorRecovery.mockResolvedValue({ recovery_at: later })
    render(<ConfirmTwoFactorRecoveryPage token="tok" />)
    expect(accounts.confirmTwoFactorRecovery).not.toHaveBeenCalled()

    await click('Start the waiting time')
    expect(accounts.confirmTwoFactorRecovery).toHaveBeenCalledWith('tok')
    expect(screen.getByRole('status')).toHaveTextContent('The waiting time started')
  })

  it('an old link says so', async () => {
    accounts.confirmTwoFactorRecovery.mockRejectedValue(
      new ApiError('This link is invalid or has expired.', 404),
    )
    render(<ConfirmTwoFactorRecoveryPage token="old" />)
    await click('Start the waiting time')
    expect(screen.getByText('This link is invalid or has expired.')).toBeTruthy()
  })

  it('the cancel link stops it', async () => {
    accounts.cancelTwoFactorRecoveryByLink.mockResolvedValue(undefined)
    render(<CancelTwoFactorRecoveryPage token="c1" />)
    await click('Cancel the request')
    expect(accounts.cancelTwoFactorRecoveryByLink).toHaveBeenCalledWith('c1')
    expect(screen.getByRole('status')).toHaveTextContent('Two-step verification stays on')
  })
})

describe('signed-in devices', () => {
  it('every page shows a waiting request, and it goes when cancelled anywhere', async () => {
    security.twoFactorStatus.mockResolvedValue({
      enabled: true,
      recovery_codes_left: 10,
      recovery_at: later,
    })
    await act(async () => {
      render(<TwoFactorRecoveryNotice />)
    })
    const notice = screen.getByRole('region', { name: 'Account security' })
    expect(notice).toHaveTextContent('Someone asked to turn off two-step verification')

    await click('Review in Settings')
    expect(openUserSettings).toHaveBeenCalledWith('security')

    emit('two_factor_recovery', { recovery_at: null })
    expect(screen.queryByRole('region', { name: 'Account security' })).toBeNull()
  })

  it('settings cancel it', async () => {
    security.twoFactorStatus.mockResolvedValue({
      enabled: true,
      recovery_codes_left: 10,
      recovery_at: later,
    })
    security.cancelTwoFactorRecovery.mockResolvedValue({
      enabled: true,
      recovery_codes_left: 10,
      recovery_at: null,
    })
    await act(async () => {
      render(<SecuritySection user={{ id: 'u1' } as never} onChange={() => {}} />)
    })
    expect(screen.getByRole('group', { name: 'Request to turn it off' })).toBeTruthy()

    await click('Cancel the request')
    expect(security.cancelTwoFactorRecovery).toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'Request to turn it off' })).toBeNull()
  })
})
