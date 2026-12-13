// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { resendConfirmation, signIn, type User } from '../api/accounts'
import { afterPasswordSignIn } from '../keys/accountKeys'
import { Field, FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { collect, emailError } from '../validation'
import { GoogleButton } from './GoogleButton'
import { setPendingTwoFactor } from './twoFactorStep'
import { googleErrorMessage } from './googleErrors'
import { useSubmit } from './useSubmit'

type Props = {
  onSignedIn: (user: User) => void
  /** ?error= code from a failed Google sign-in */
  googleError?: string | null
}

export function LoginPage({ onSignedIn, googleError = null }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, errors, message, status, run } = useSubmit()
  const [resent, setResent] = useState(false)
  const { t } = useTranslation()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        email: emailError(email),
        password: password ? undefined : t('auth.signIn.enterPassword'),
      }),
      async () => {
        const result = await signIn(email.trim(), password)
        const { vaultKey, salt } = result
        // Two-step verification is on: the code first, then the keys (ADR 0058).
        if (result.twoFactor)
          return setPendingTwoFactor({ ...result.twoFactor, keys: { vaultKey, salt } })
        // The same password opens the account's keys on this device (ADR 0029).
        await afterPasswordSignIn(result.user, vaultKey, salt)
        onSignedIn(result.user)
      },
    )
  }

  return (
    <section>
      <h2>{t('auth.signIn.heading')}</h2>
      <FormMessage reserve={false} text={googleErrorMessage(googleError)} />
      <GoogleButton onSignedIn={onSignedIn} />
      <form className="stack-form" onSubmit={submit} noValidate>
        <Field
          label={t('auth.signIn.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <Field
          label={t('auth.signIn.password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <button type="submit" disabled={busy}>
          {busy ? t('auth.signIn.busy') : t('auth.signIn.submit')}
        </button>
        <FormMessage text={message} />
        {status === 403 && !resent && (
          <button
            type="button"
            className="link-button"
            onClick={() => void resendConfirmation(email.trim()).then(() => setResent(true))}
          >
            {t('auth.signIn.resend')}
          </button>
        )}
        <FormMessage
          reserve={false}
          kind="info"
          text={resent ? t('auth.signIn.resent') : undefined}
        />
      </form>
      <p>
        <Link to="/forgot-password">{t('auth.signIn.forgot')}</Link> ·{' '}
        <Link to="/register">{t('auth.signIn.create')}</Link>
      </p>
    </section>
  )
}
