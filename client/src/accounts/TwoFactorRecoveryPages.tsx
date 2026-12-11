// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links in the lost-authenticator emails (ADR 0062). Each acts only when
 * the button is pressed, so a mail scanner opening the link changes nothing.
 */
import { useState } from 'react'
import { cancelTwoFactorRecoveryByLink, confirmTwoFactorRecovery } from '../api/accounts'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { formatDateTime } from '../ui/dates'
import { useSubmit } from './useSubmit'

/** /recover-two-factor?token=…: starts the waiting time. */
export function ConfirmTwoFactorRecoveryPage({ token }: { token: string | null }) {
  const [readyAt, setReadyAt] = useState<string>()
  const { busy, message, run } = useSubmit()

  const start = () =>
    void run({}, async () => setReadyAt((await confirmTwoFactorRecovery(token ?? '')).recovery_at))

  return (
    <section>
      <h2>Turn off two-step verification</h2>
      {readyAt ? (
        <>
          <p role="status">
            The waiting time started. After <strong>{formatDateTime(readyAt)}</strong>, sign in with
            your password to finish: two-step verification goes off and every other device is signed
            out.
          </p>
          <p className="muted">
            If this was not you, use the cancel link in the email we just sent, and change your
            password.
          </p>
        </>
      ) : (
        <>
          <p>
            You lost your authenticator app and your recovery codes. Two-step verification can be
            turned off after a 3-day wait, so that the account&apos;s owner can stop it if someone
            else asked.
          </p>
          <button type="button" disabled={busy || !token} onClick={start}>
            {busy ? 'Starting…' : 'Start the waiting time'}
          </button>
          <FormMessage text={token ? message : 'This link is incomplete.'} />
        </>
      )}
      <p>
        <Link to="/login">Back to sign in</Link>
      </p>
    </section>
  )
}

/** /cancel-two-factor-recovery?token=…: stops a waiting request. */
export function CancelTwoFactorRecoveryPage({ token }: { token: string | null }) {
  const [done, setDone] = useState(false)
  const { busy, message, run } = useSubmit()

  const cancel = () =>
    void run({}, async () => {
      await cancelTwoFactorRecoveryByLink(token ?? '')
      setDone(true)
    })

  return (
    <section>
      <h2>Keep two-step verification on</h2>
      {done ? (
        <p role="status">
          Cancelled. Two-step verification stays on. If you did not ask for this, change your
          password: someone knows it.
        </p>
      ) : (
        <>
          <p>Someone asked to turn off two-step verification on your account. Stop it here.</p>
          <button type="button" disabled={busy || !token} onClick={cancel}>
            {busy ? 'Cancelling…' : 'Cancel the request'}
          </button>
          <FormMessage text={token ? message : 'This link is incomplete.'} />
        </>
      )}
      <p>
        <Link to="/login">Back to sign in</Link>
      </p>
    </section>
  )
}
