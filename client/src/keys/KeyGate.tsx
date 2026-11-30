// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import type { User } from '../api/accounts'
import { useSubmit } from '../accounts/useSubmit'
import { Field, FormMessage } from '../components/Field'
import { collect, passwordError } from '../validation'
import {
  checkKeys,
  createWithMessagePassword,
  startOver,
  unlock,
  useAccountKeys,
  type KeysState,
} from './accountKeys'

/**
 * Shown while this device cannot open the account's messages (ADR 0029): set a
 * message password (Google accounts, the first time), type the password that
 * opens the vault, or start over with new keys.
 */
export function KeyGate({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const state = useAccountKeys()
  return (
    <section className="key-gate">
      <Body state={state} user={user} />
      <p>
        <button type="button" className="link-button" onClick={onSignOut}>
          Sign out
        </button>
      </p>
    </section>
  )
}

function Body({ state, user }: { state: KeysState; user: User }) {
  if (state.status === 'checking' || state.status === 'ready')
    return <p role="status">Opening your messages…</p>
  if (state.status === 'failed')
    return (
      <>
        <h2>Your messages could not be opened</h2>
        <p className="muted">Check your connection and try again.</p>
        <button type="button" onClick={() => void checkKeys(user)}>
          Try again
        </button>
      </>
    )
  if (state.status === 'create') return <NewPassword user={user} />
  return <Unlock user={user} secret={state.secret} previous={state.previous} />
}

/** A Google account's first keys: a message password, typed twice. */
function NewPassword({ user, replacing = false }: { user: User; replacing?: boolean }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        password: passwordError(password),
        again: again === password ? undefined : 'The two passwords differ.',
      }),
      () => (replacing ? startOver(user, password) : createWithMessagePassword(user, password)),
    )
  }

  return (
    <form className="stack-form" onSubmit={submit} noValidate>
      <h2>{replacing ? 'Choose a new message password' : 'Set a message password'}</h2>
      <p className="muted">
        Your messages are end-to-end encrypted: not even Nosilence can read them. You signed in with
        Google, so choose a password that opens them when you sign in on a new device. Keep it safe;
        Nosilence cannot recover it.
      </p>
      <Field
        label="Message password"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />
      <Field
        label="Message password again"
        type="password"
        autoComplete="new-password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        error={errors.again}
      />
      <button type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      <FormMessage text={message} />
    </form>
  )
}

function Unlock({
  user,
  secret,
  previous,
}: {
  user: User
  secret: 'password' | 'message_password'
  previous: boolean
}) {
  const [typed, setTyped] = useState('')
  const [startingOver, setStartingOver] = useState(false)
  const { busy, errors, message, run } = useSubmit()
  const label =
    secret === 'message_password' ? 'Message password' : previous ? 'Previous password' : 'Password'

  if (startingOver && !user.key_salt) return <NewPassword user={user} replacing />

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(collect({ typed: typed ? undefined : 'Enter the password.' }), () =>
      unlock(user, typed),
    )
  }

  function confirmStartOver() {
    if (
      !window.confirm(
        'Start over with new keys? New messages will work; messages from before cannot be opened again.',
      )
    )
      return
    if (!user.key_salt) return setStartingOver(true)
    void run({}, () => startOver(user))
  }

  return (
    <form className="stack-form" onSubmit={submit} noValidate>
      <h2>
        {previous
          ? 'Your messages are locked with your previous password'
          : secret === 'message_password'
            ? 'Enter your message password'
            : 'Enter your password'}
      </h2>
      <p className="muted">
        {previous
          ? 'Your password was reset. Enter the previous one to open your earlier messages on this device, or start over.'
          : 'It opens your end-to-end encrypted messages on this device.'}
      </p>
      <Field
        label={label}
        type="password"
        autoComplete={secret === 'password' && !previous ? 'current-password' : 'off'}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        error={errors.typed}
      />
      <button type="submit" disabled={busy}>
        {busy ? 'Opening…' : 'Open my messages'}
      </button>
      <FormMessage text={message} />
      <p className="muted">
        {secret === 'message_password' ? 'Forgot it?' : previous ? 'Do not have it?' : 'Forgot it?'}{' '}
        <button type="button" className="link-button" onClick={confirmStartOver}>
          Start over
        </button>
      </p>
    </form>
  )
}
