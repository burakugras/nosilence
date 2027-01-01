// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { useEffect, useState, type FormEvent } from 'react'
import {
  checkConfirmation,
  confirmEmail,
  signIn,
  type Confirmation,
  type User,
} from '../api/accounts'
import { ApiError } from '../api/http'
import { Field, FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { afterPasswordSignIn } from '../keys/accountKeys'
import { collect } from '../validation'
import { useSubmit } from './useSubmit'

type Props = {
  token: string | null
  /** Absent when someone is signed in here already: then it only confirms. */
  onSignedIn?: (user: User) => void
}

/**
 * Opened from the confirmation email: /confirm?token=... It asks for the
 * password chosen at sign-up (ADR 0212): the link shows that the address is
 * theirs, the password that the account is. Then it signs in with it.
 */
export function ConfirmPage({ token, onSignedIn }: Props) {
  const { t } = useTranslation()
  const [account, setAccount] = useState<Confirmation>()
  const [link, setLink] = useState<'checking' | 'ok' | 'bad' | 'unheard'>(
    token ? 'checking' : 'bad',
  )
  const [round, setRound] = useState(0)
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const { busy, errors, message, status, run } = useSubmit()

  useEffect(() => {
    if (!token) return
    let live = true
    checkConfirmation(token)
      .then((found) => {
        if (!live) return
        setAccount(found)
        setLink('ok')
      })
      .catch(
        (e: unknown) =>
          live && setLink(e instanceof ApiError && e.status === 422 ? 'bad' : 'unheard'),
      )
    return () => {
      live = false
    }
  }, [token, round])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!token || !account) return
    void run(
      collect({ password: password ? undefined : t('auth.signIn.enterPassword') }),
      async () => {
        await confirmEmail(token, password, account.key_salt)
        // From here on the link is used: whatever follows, the address is confirmed.
        setDone(true)
        if (!onSignedIn) return
        const result = await signIn(account.email, password)
        if (result.twoFactor) return
        await afterPasswordSignIn(result.user, result.vaultKey, result.salt)
        onSignedIn(result.user)
      },
    )
  }

  // Sending found it used or expired meanwhile: the same notice.
  const bad = link === 'bad' || (status === 422 && !errors.password)

  return (
    <section>
      <h2>{t('accounts.confirmYourEmail')}</h2>
      {done ? (
        <p role="status">
          {t('accounts.yourEmailIsConfirmed')}{' '}
          {busy ? t('auth.signIn.busy') : <Link to="/login">{t('accounts.signIn')}</Link>}
        </p>
      ) : bad ? (
        <p role="alert">
          {t('accounts.thisLinkIsInvalidOr')} {t('accounts.signUpAgainOrAsk')}
        </p>
      ) : link === 'unheard' ? (
        <>
          <p role="alert">{t('accounts.somethingWentWrong')}</p>
          <button
            type="button"
            onClick={() => {
              setLink('checking')
              setRound((n) => n + 1)
            }}
          >
            {t('ui.tryAgain')}
          </button>
        </>
      ) : !account ? (
        <p role="status">{t('ui.loading')}</p>
      ) : (
        <>
          <p>
            <Trans
              i18nKey="accounts.confirmWithPassword"
              values={{ email: account.email }}
              components={{ strong: <strong /> }}
            />
          </p>
          <form className="stack-form" onSubmit={submit} noValidate>
            {/* Tells a password manager which account it is. */}
            <input
              type="email"
              autoComplete="username"
              value={account.email}
              readOnly
              hidden
              aria-hidden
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
              {busy
                ? t('accounts.confirming')
                : onSignedIn
                  ? t('accounts.confirmAndSignIn')
                  : t('accounts.confirm')}
            </button>
            <FormMessage text={message} />
          </form>
          <p>
            <Link to="/forgot-password">{t('auth.signIn.forgot')}</Link>
          </p>
          <p className="muted">{t('accounts.notYouCloseThis')}</p>
        </>
      )}
    </section>
  )
}
