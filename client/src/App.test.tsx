// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchTheRest } from './ui/later'
import App from './App'
import { setPendingDesktopSignup } from './accounts/desktopSignup'
import { resetAccountKeysForTests } from './keys/accountKeys'
import { memoryStore } from './keys/keyStore'
import { keep, recall } from './data/memoryCache'

vi.mock('./gateway/userLive', () => ({
  startUserLive: () => () => {},
  onUserEvent: () => () => {},
  useUserEvents: () => {},
}))
// No account has keys on the server yet.
vi.mock('./api/keys', () => ({ myKeys: () => Promise.resolve(null) }))
vi.mock('./api/conversations', () => ({ listConversations: () => Promise.resolve([]) }))
vi.mock('./api/communities', () => ({
  listCommunities: () => Promise.resolve([{ id: 'c1', name: 'Ekip', role: 'owner' }]),
  previewInvite: () => Promise.resolve({ id: 'c1', name: 'Ekip' }),
  listOffers: () => Promise.resolve([]),
}))

const session = vi.hoisted(() => ({ end: () => {} }))
vi.mock('./gateway/phoenixGateway', async (original) => ({
  ...(await original<typeof import('./gateway/phoenixGateway')>()),
  onSessionEnd: (_userId: string, handler: () => void) => {
    session.end = handler
    return () => {}
  },
}))
const startOver = vi.hoisted(() => vi.fn())
vi.mock('./accounts/startOver', () => ({ startOver }))
vi.mock('./api/accounts', async (original) => ({
  ...(await original<typeof import('./api/accounts')>()),
  signOut: () => Promise.resolve(),
}))

const user = { id: 'u1', email: 'burak@example.com', display_name: 'Burak', username: 'burak' }

// The later parts (ADR 0187) are here before any test: reading them takes a while.
beforeAll(fetchTheRest, 60_000)

describe('App', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))
  // This device already opened u1's keys (ADR 0029).
  beforeEach(async () => {
    const store = memoryStore()
    await store.put('u1', { secret: new Uint8Array(64), publicKey: new Uint8Array(64) })
    resetAccountKeysForTests(store)
  })

  it('a device without the keys opens them first, asking nothing (ADR 0032)', async () => {
    render(<App loadUser={() => Promise.resolve({ ...user, id: 'g1', key_salt: null })} />)
    // The encryption module, which the tests have no server for, is asked for three times.
    expect(
      await screen.findByText(/Opening your messages|could not be opened/, {}, { timeout: 4_500 }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/password/i)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ekip' })).toBeNull()
  })

  it('asks for a username once, before anything else', async () => {
    render(<App loadUser={() => Promise.resolve({ ...user, username: null })} />)
    expect(await screen.findByRole('heading', { name: 'Choose a username' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ekip' })).toBeNull()
  })

  it('a desktop Google sign-up shows only its form, not the sign-in page', async () => {
    const signedIn = { id: 'u9', email: 'new@example.com', display_name: 'Neo' }
    setPendingDesktopSignup({
      signup: { email: 'new@example.com', name: 'Neo' },
      complete: () => Promise.resolve(signedIn),
    })
    render(<App loadUser={() => Promise.resolve(null)} />)

    expect(await screen.findByText('Signed in with Google as new@example.com.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Password')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
  })

  it('shows the sign-in page when nobody is signed in', async () => {
    render(<App loadUser={() => Promise.resolve(null)} />)
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('signed in: communities on the rail, the user and settings at the bottom left', async () => {
    render(<App loadUser={() => Promise.resolve(user)} />)
    expect(await screen.findByRole('link', { name: 'Ekip' })).toHaveAttribute('href', '/c/c1')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('@burak')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const settings = await screen.findByRole('dialog', { name: 'Settings' })
    fireEvent.click(within(settings).getByRole('button', { name: 'Account' }))
    expect(within(settings).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    fireEvent.click(within(settings).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
  })

  it('signing out starts the app afresh, so the next account opens at its own home (ADR 0096)', async () => {
    startOver.mockClear()
    render(<App loadUser={() => Promise.resolve(user)} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }))
    const settings = await screen.findByRole('dialog', { name: 'Settings' })
    fireEvent.click(within(settings).getByRole('button', { name: 'Account' }))
    fireEvent.click(within(settings).getByRole('button', { name: 'Sign out' }))
    await vi.waitFor(() => expect(startOver).toHaveBeenCalledWith('/login'))
  })

  it('a session ended elsewhere leaves nothing here either (ADR 0192)', async () => {
    startOver.mockClear()
    const store = memoryStore()
    await store.put('u1', { secret: new Uint8Array(64), publicKey: new Uint8Array(64) })
    resetAccountKeysForTests(store)
    render(<App loadUser={() => Promise.resolve(user)} />)
    await screen.findByRole('button', { name: 'Settings' })
    keep('messages:x', ['secret'])
    session.end()
    await vi.waitFor(() => expect(startOver).toHaveBeenCalledWith('/login'))
    expect(recall('messages:x')).toBeUndefined()
    expect(await store.get('u1')).toBeFalsy()
  })

  it('opens the register page from its link', async () => {
    render(<App loadUser={() => Promise.resolve(null)} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }))
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
  })

  it('asks to sign in first when an invite link is opened signed out', async () => {
    window.history.replaceState(null, '', '/invite?token=abc')
    render(<App loadUser={() => Promise.resolve(null)} />)
    // Who invites them, before signing in (ADR 0077); kept for this tab.
    expect(
      await screen.findByRole('heading', { name: 'You are invited to Ekip' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Sign in or create an account to join.')).toBeInTheDocument()
    expect(sessionStorage.getItem('nosilence.pendingInvite')).toBe('abc')
  })

  it('a kept invite opens once the account is ready (ADR 0077)', async () => {
    sessionStorage.setItem('nosilence.pendingInvite', 'abc')
    window.history.replaceState(null, '', '/')
    render(<App loadUser={() => Promise.resolve(user)} />)
    expect(
      await screen.findByRole('heading', { name: 'You are invited to Ekip' }),
    ).toBeInTheDocument()
    expect(window.location.search).toBe('?token=abc')
    expect(sessionStorage.getItem('nosilence.pendingInvite')).toBeNull()
  })

  it('a pasted invite link opens the invite (the desktop app has no address bar)', async () => {
    render(<App loadUser={() => Promise.resolve(user)} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Create or join a community' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create or join a community' })
    const field = within(dialog).getByRole('textbox')
    // A name would make a community; a link opens its invite.
    fireEvent.change(field, { target: { value: 'Board games' } })
    expect(within(dialog).getByText('Create “Board games”')).toBeInTheDocument()

    const code = 'Q2hhbmdlTWVJbnRvQVJlYWxUb2tlbkZvclRlc3RzMTIz'
    fireEvent.change(field, { target: { value: `http://127.0.0.1:5173/invite?token=${code}` } })
    expect(within(dialog).getByText('Open this invite')).toBeInTheDocument()
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(
      await screen.findByRole('heading', { name: 'You are invited to Ekip' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Create or join a community' })).toBeNull()
    expect(window.location.search).toBe(`?token=${code}`)
  })

  it('an unknown address says so, with a way home (ADR 0077)', async () => {
    window.history.replaceState(null, '', '/nowhere/at/all')
    render(<App loadUser={() => Promise.resolve(user)} />)
    expect(await screen.findByText('Nothing lives at this address.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Back home' }))
    expect(window.location.pathname).toBe('/')
  })

  it('shows the invite when signed in', async () => {
    window.history.replaceState(null, '', '/invite?token=abc')
    render(<App loadUser={() => Promise.resolve(user)} />)
    expect(
      await screen.findByRole('heading', { name: 'You are invited to Ekip' }),
    ).toBeInTheDocument()
  })

  it('shows the confirmation page for email links even when signed out', async () => {
    window.history.replaceState(null, '', '/confirm')
    render(<App loadUser={() => Promise.resolve(null)} />)
    expect(await screen.findByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid or has expired/)
  })
})
