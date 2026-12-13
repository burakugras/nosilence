// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { desktopGoogle, GOOGLE_SIGN_IN_URL, providers, type User } from '../api/accounts'
import { ApiError } from '../api/http'
import { cancelDesktopGoogleSignIn, isDesktop } from '../platform'
import { FormMessage } from '../components/Field'
import { setPendingDesktopSignup } from './desktopSignup'
import { setPendingTwoFactor } from './twoFactorStep'

type Props = {
  check?: typeof providers
  /** Desktop app: Google in the system browser (tests replace it). */
  signIn?: typeof desktopGoogle
  /** Desktop app: called after Google sign-in in the system browser succeeded. */
  onSignedIn?: (user: User) => void
}

/** "Continue with Google", shown only when the server has Google configured. */
export function GoogleButton({ check = providers, signIn, onSignedIn }: Props) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()
  const { t } = useTranslation()

  useEffect(() => {
    let active = true
    check()
      .then((p) => active && setEnabled(p.google))
      .catch(() => active && setEnabled(false))
    return () => {
      active = false
    }
  }, [check])

  if (!enabled) return null

  if (isDesktop) {
    const start = async () => {
      setBusy(true)
      setMessage(undefined)
      try {
        const outcome = await (signIn ?? desktopGoogle)()
        if ('user' in outcome) onSignedIn?.(outcome.user)
        // Two-step verification is on: the app shows the code form (ADR 0058).
        else if ('twoFactor' in outcome) setPendingTwoFactor(outcome.twoFactor)
        // A new account: the app shows only the sign-up form (App.tsx).
        else setPendingDesktopSignup(outcome)
      } catch (e) {
        const text = e instanceof ApiError ? e.message : t('auth.google.failed')
        setMessage(text || undefined)
      } finally {
        setBusy(false)
      }
    }
    return (
      <>
        <p className="google-sign-in" data-or={t('auth.google.or')}>
          <button type="button" disabled={busy} onClick={() => void start()}>
            {busy ? t('auth.google.waiting') : t('auth.google.continue')}
          </button>
          {busy && (
            <>
              {' '}
              <button
                type="button"
                className="link-button"
                onClick={() => void cancelDesktopGoogleSignIn()}
              >
                {t('common.cancel')}
              </button>
            </>
          )}
        </p>
        <FormMessage text={message} />
      </>
    )
  }

  return (
    <p className="google-sign-in" data-or={t('auth.google.or')}>
      <a className="button-link" href={GOOGLE_SIGN_IN_URL}>
        {t('auth.google.continue')}
      </a>
    </p>
  )
}
