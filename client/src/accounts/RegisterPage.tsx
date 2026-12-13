// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { register, type User } from '../api/accounts'
import { Field, FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { collect, displayNameError, emailError, MIN_PASSWORD, passwordError } from '../validation'
import { GoogleButton } from './GoogleButton'
import { useSubmit } from './useSubmit'

export function RegisterPage({ onSignedIn }: { onSignedIn?: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [adult, setAdult] = useState(false)
  const [done, setDone] = useState(false)
  const { busy, errors, message, run } = useSubmit()
  const { t } = useTranslation()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        email: emailError(email),
        display_name: displayNameError(displayName),
        password: passwordError(password),
        age_confirmed: adult ? undefined : t('auth.register.mustBeAdult'),
      }),
      async () => {
        await register({
          email: email.trim(),
          display_name: displayName.trim(),
          password,
          age_confirmed: adult,
        })
        setDone(true)
      },
    )
  }

  if (done) {
    return (
      <section>
        <h2>{t('auth.register.checkEmail')}</h2>
        <p>
          <Trans
            i18nKey="auth.register.sent"
            values={{ email: email.trim() }}
            components={{ strong: <strong /> }}
          />
        </p>
        <Link to="/login">{t('auth.register.back')}</Link>
      </section>
    )
  }

  return (
    <section>
      <h2>{t('auth.register.heading')}</h2>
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
          label={t('auth.register.displayName')}
          autoComplete="nickname"
          maxLength={64}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.display_name}
        />
        <Field
          label={t('auth.register.password', { count: MIN_PASSWORD })}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            aria-invalid={errors.age_confirmed ? true : undefined}
          />
          {t('auth.register.adult')}
        </label>
        {errors.age_confirmed && <p className="field-error">{errors.age_confirmed}</p>}
        <button type="submit" disabled={busy}>
          {busy ? t('auth.register.busy') : t('auth.register.submit')}
        </button>
        <FormMessage text={message} />
      </form>
      <p>
        {t('auth.register.haveAccount')} <Link to="/login">{t('auth.register.signIn')}</Link>
      </p>
    </section>
  )
}
