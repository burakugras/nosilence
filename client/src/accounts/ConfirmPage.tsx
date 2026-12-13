// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { confirmEmail } from '../api/accounts'
import { ApiError } from '../api/http'
import { Link } from '../components/Link'

type State = 'working' | 'confirmed' | 'failed'

/** Opened from the confirmation email: /confirm?token=... */
export function ConfirmPage({ token }: { token: string | null }) {
  const { t } = useTranslation()
  const [state, setState] = useState<State>(token ? 'working' : 'failed')
  const [message, setMessage] = useState<string>()
  // React's StrictMode runs effects twice in development; a token works only once.
  const sent = useRef(false)

  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    confirmEmail(token)
      .then(() => setState('confirmed'))
      .catch((error: unknown) => {
        setState('failed')
        setMessage(error instanceof ApiError ? error.message : undefined)
      })
  }, [token])

  return (
    <section>
      <h2>{t('accounts.confirmYourEmail')}</h2>
      {state === 'working' && <p role="status">{t('accounts.confirming')}</p>}
      {state === 'confirmed' && (
        <p role="status">
          {t('accounts.yourEmailIsConfirmed')} <Link to="/login">{t('accounts.signIn')}</Link>
        </p>
      )}
      {state === 'failed' && (
        <p role="alert">
          {message ?? t('accounts.thisLinkIsInvalidOr')} {t('accounts.signUpAgainOrAsk')}
        </p>
      )}
    </section>
  )
}
