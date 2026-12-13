// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { requestPasswordReset, resetPassword } from '../api/accounts'
import { Field, FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { collect, emailError, MIN_PASSWORD, passwordError } from '../validation'
import { useSubmit } from './useSubmit'

export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(collect({ email: emailError(email) }), async () => {
      await requestPasswordReset(email.trim())
      setSent(true)
    })
  }

  return (
    <section>
      <h2>{t('accounts.resetYourPassword')}</h2>
      {sent ? (
        <p role="status">{t('accounts.ifAnAccountExistsFor')}</p>
      ) : (
        <form className="stack-form" onSubmit={submit} noValidate>
          <Field
            label={t('accounts.email')}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
          <button type="submit" disabled={busy}>
            {busy ? t('accounts.sending') : t('accounts.sendResetLink')}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      <p>
        <Link to="/login">{t('accounts.backToSignIn')}</Link>
      </p>
    </section>
  )
}

/** Opened from the reset email: /reset-password?token=... */
export function ResetPasswordPage({ token }: { token: string | null }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(collect({ password: passwordError(password) }), async () => {
      await resetPassword(token ?? '', password)
      setDone(true)
    })
  }

  return (
    <section>
      <h2>{t('accounts.chooseANewPassword')}</h2>
      {done ? (
        <p role="status">
          {t('accounts.passwordChangedYouWereSigned')}{' '}
          <Link to="/login">{t('accounts.signIn')}</Link>
        </p>
      ) : (
        <form className="stack-form" onSubmit={submit} noValidate>
          <Field
            label={t('accounts.newPasswordAtLeastCharacters', { MINPASSWORD: MIN_PASSWORD })}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
          />
          <button type="submit" disabled={busy || !token}>
            {busy ? t('accounts.saving') : t('accounts.setNewPassword')}
          </button>
          <FormMessage text={token ? message : t('accounts.thisLinkIsMissingIts')} />
        </form>
      )}
    </section>
  )
}
