// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import { verifyTwoFactor, type User } from '../api/accounts'
import { afterPasswordSignIn } from '../keys/accountKeys'
import { Field, FormMessage } from '../components/Field'
import { navigate } from '../router'
import { collect } from '../validation'
import { setPendingTwoFactor, type PendingTwoFactor } from './twoFactorStep'
import { useSubmit } from './useSubmit'

type Props = {
  pending: PendingTwoFactor
  onSignedIn: (user: User) => void
  /** Tests replace the server call. */
  verify?: typeof verifyTwoFactor
}

/** The code from the authenticator app, or a recovery code (ADR 0058). */
export function TwoFactorPage({ pending, onSignedIn, verify = verifyTwoFactor }: Props) {
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const { busy, errors, message, status, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        code: code.trim() ? undefined : recovery ? 'Enter a recovery code.' : 'Enter the code.',
      }),
      async () => {
        const user = await verify(code.trim(), pending)
        if (pending.keys) await afterPasswordSignIn(user, pending.keys.vaultKey, pending.keys.salt)
        setPendingTwoFactor(null)
        onSignedIn(user)
      },
    )
  }

  function startOver() {
    setPendingTwoFactor(null)
    navigate('/login', { replace: true })
  }

  // The ticket ran out (10 minutes) or was used: only starting over helps.
  if (status === 410)
    return (
      <section>
        <h2>Two-step verification</h2>
        <FormMessage text={message} />
        <button type="button" onClick={startOver}>
          Sign in again
        </button>
      </section>
    )

  return (
    <section>
      <h2>Two-step verification</h2>
      <p className="muted">
        {recovery
          ? 'Type one of the recovery codes you saved when you turned this on. Each works once.'
          : 'Open your authenticator app and type the 6-digit code for Nosilence.'}
      </p>
      <form className="stack-form" onSubmit={submit} noValidate>
        <Field
          label={recovery ? 'Recovery code' : 'Code'}
          autoComplete="one-time-code"
          inputMode={recovery ? 'text' : 'numeric'}
          autoFocus
          spellCheck={false}
          maxLength={recovery ? 20 : 8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={errors.code}
        />
        <button type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Verify'}
        </button>
        <FormMessage text={message} />
      </form>
      <p>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setRecovery(!recovery)
            setCode('')
          }}
        >
          {recovery ? 'Use the authenticator app' : 'Use a recovery code'}
        </button>{' '}
        ·{' '}
        <button type="button" className="link-button" onClick={startOver}>
          Start over
        </button>
      </p>
    </section>
  )
}
