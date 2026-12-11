// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import {
  finishTwoFactorRecovery,
  requestTwoFactorRecovery,
  verifyTwoFactor,
  type User,
} from '../api/accounts'
import { afterPasswordSignIn } from '../keys/accountKeys'
import { Field, FormMessage } from '../components/Field'
import { navigate } from '../router'
import { formatDateTime } from '../ui/dates'
import { collect } from '../validation'
import { setPendingTwoFactor, type PendingTwoFactor } from './twoFactorStep'
import { useSubmit } from './useSubmit'

type Props = {
  pending: PendingTwoFactor
  onSignedIn: (user: User) => void
  /** Tests replace the server calls. */
  verify?: typeof verifyTwoFactor
  requestRecovery?: typeof requestTwoFactorRecovery
  finishRecovery?: typeof finishTwoFactorRecovery
}

/**
 * The lost-authenticator path (ADR 0062): explained, the link emailed, or a
 * request that waits until `at` (ready once that time has passed).
 */
type Lost = { kind: 'ask' } | { kind: 'sent' } | { kind: 'waiting'; at: string; ready: boolean }

const waiting = (at: string): Lost => ({
  kind: 'waiting',
  at,
  ready: new Date(at).getTime() <= Date.now(),
})

/** The code from the authenticator app, or a recovery code (ADR 0058). */
export function TwoFactorPage({
  pending,
  onSignedIn,
  verify = verifyTwoFactor,
  requestRecovery = requestTwoFactorRecovery,
  finishRecovery = finishTwoFactorRecovery,
}: Props) {
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [lost, setLost] = useState<Lost | null>(
    pending.recovery_at ? waiting(pending.recovery_at) : null,
  )
  const { busy, errors, message, status, run } = useSubmit()

  async function signedIn(user: User) {
    if (pending.keys) await afterPasswordSignIn(user, pending.keys.vaultKey, pending.keys.salt)
    setPendingTwoFactor(null)
    onSignedIn(user)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        code: code.trim() ? undefined : recovery ? 'Enter a recovery code.' : 'Enter the code.',
      }),
      async () => signedIn(await verify(code.trim(), pending)),
    )
  }

  const askForLink = () =>
    void run({}, async () => {
      const reply = await requestRecovery(pending)
      setLost(reply.status === 'waiting' ? waiting(reply.recovery_at) : { kind: 'sent' })
    })

  const finish = () => void run({}, async () => signedIn(await finishRecovery(pending)))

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

  if (lost?.kind === 'ask' || lost?.kind === 'sent')
    return (
      <section>
        <h2>Lost your authenticator?</h2>
        {lost.kind === 'sent' ? (
          <p role="status">
            Check your email. Open the link within an hour to start the waiting time.
          </p>
        ) : (
          <>
            <p>
              If you lost both your authenticator app and your recovery codes, two-step verification
              can be turned off. We email you a link; once you open it there is a 3-day wait, so
              that you can stop it if it was not you. At the end every other device is signed out.
            </p>
            <button type="button" disabled={busy} onClick={askForLink}>
              {busy ? 'Sending…' : 'Email me a link'}
            </button>
            <FormMessage text={message} />
          </>
        )}
        <p>
          <button type="button" className="link-button" onClick={() => setLost(null)}>
            Back to the code
          </button>
        </p>
      </section>
    )

  const ready = lost?.kind === 'waiting' && lost.ready

  return (
    <section>
      <h2>Two-step verification</h2>
      {lost?.kind === 'waiting' && (
        <div className="banner inline" role="status">
          {ready ? (
            <>
              <p>The waiting time to turn off two-step verification is over.</p>
              <button type="button" disabled={busy} onClick={finish}>
                {busy ? 'Turning off…' : 'Turn it off and sign in'}
              </button>
            </>
          ) : (
            <p>
              A request to turn off two-step verification is waiting. Sign in after{' '}
              <strong>{formatDateTime(lost.at)}</strong> to finish it. Using a code here cancels it.
            </p>
          )}
        </div>
      )}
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
        {!lost && (
          <>
            <button type="button" className="link-button" onClick={() => setLost({ kind: 'ask' })}>
              Lost both?
            </button>{' '}
            ·{' '}
          </>
        )}
        <button type="button" className="link-button" onClick={startOver}>
          Start over
        </button>
      </p>
    </section>
  )
}
