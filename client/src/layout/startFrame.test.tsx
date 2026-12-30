// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { ApiError } from '../api/http'
import { StartFrame } from './StartFrame'

vi.mock('../gateway/userLive', () => ({
  startUserLive: () => () => {},
  onUserEvent: () => () => {},
  useUserEvents: () => {},
}))

const MARK = 'nosilence.signed-in'
const frame = () => document.querySelector('.start-frame')
const never = () => new Promise<never>(() => {})

describe('the frame while the app starts (ADR 0188)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.useRealTimers())

  it('stands there when someone was signed in here before', () => {
    localStorage.setItem(MARK, '1')
    render(<App loadUser={never} />)
    expect(frame()).not.toBeNull()
    expect(document.querySelector('.auth-page')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  })

  it('is not shown where nobody was signed in', () => {
    render(<App loadUser={never} />)
    expect(frame()).toBeNull()
    expect(document.querySelector('.auth-page')).not.toBeNull()
  })

  it('gives way to the sign-in page, and the device forgets', async () => {
    localStorage.setItem(MARK, '1')
    render(<App loadUser={() => Promise.resolve(null)} />)
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(frame()).toBeNull()
    // Just after the page is drawn (an effect).
    await waitFor(() => expect(localStorage.getItem(MARK)).toBeNull())
  })

  it('says so in its place when the server is not heard, and asks again', async () => {
    localStorage.setItem(MARK, '1')
    const loadUser = vi.fn(() => Promise.reject(new ApiError('unavailable', 503)))
    render(<App loadUser={loadUser} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(loadUser).toHaveBeenCalledTimes(2)
    expect(frame()).not.toBeNull()
    // Not having heard is not "signed out".
    expect(localStorage.getItem(MARK)).toBe('1')
  })

  it('says what it waits for only when that takes long', () => {
    vi.useFakeTimers()
    render(<StartFrame path="/" params={new URLSearchParams()} waitingFor="Connecting…" />)
    expect(screen.queryByText('Connecting…')).toBeNull()
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByRole('status')).toHaveTextContent('Connecting…')
  })

  it('has the shape of the page: members beside a community, unless put away', () => {
    const at = (path: string) =>
      render(<StartFrame path={path} params={new URLSearchParams()} waitingFor="" />)
    const first = at('/c/1/2')
    expect(document.querySelector('.members')).not.toBeNull()
    expect(document.querySelector('.skeleton.messages')).not.toBeNull()
    first.unmount()
    localStorage.setItem('nosilence.members-hidden', '1')
    const second = at('/c/1/2')
    expect(document.querySelector('.members')).toBeNull()
    second.unmount()
    at('/')
    expect(document.querySelector('.skeleton.cards')).not.toBeNull()
  })
})
