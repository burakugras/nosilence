// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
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
  const { t } = useTranslation()
  const [readyAt, setReadyAt] = useState<string>()
  const { busy, message, run } = useSubmit()

  const start = () =>
    void run({}, async () => setReadyAt((await confirmTwoFactorRecovery(token ?? '')).recovery_at))

  return (
    <section>
      <h2>{t('accounts.turnOffTwoStepVerification')}</h2>
      {readyAt ? (
        <>
          <p role="status">
            <Trans
              i18nKey="accounts.waitingStarted"
              values={{ at: formatDateTime(readyAt) }}
              components={{ strong: <strong /> }}
            />
          </p>
          <p className="muted">{t('accounts.ifThisWasNotYou')}</p>
        </>
      ) : (
        <>
          <p>{t('accounts.youLostYourAuthenticatorApp')}</p>
          <button type="button" disabled={busy || !token} onClick={start}>
            {busy ? t('accounts.starting') : t('accounts.startTheWaitingTime')}
          </button>
          <FormMessage text={token ? message : t('accounts.thisLinkIsIncomplete')} />
        </>
      )}
      <p>
        <Link to="/login">{t('accounts.backToSignIn')}</Link>
      </p>
    </section>
  )
}

/** /cancel-two-factor-recovery?token=…: stops a waiting request. */
export function CancelTwoFactorRecoveryPage({ token }: { token: string | null }) {
  const { t } = useTranslation()
  const [done, setDone] = useState(false)
  const { busy, message, run } = useSubmit()

  const cancel = () =>
    void run({}, async () => {
      await cancelTwoFactorRecoveryByLink(token ?? '')
      setDone(true)
    })

  return (
    <section>
      <h2>{t('accounts.keepTwoStepVerificationOn')}</h2>
      {done ? (
        <p role="status">{t('accounts.cancelledTwoStepVerificationStays')}</p>
      ) : (
        <>
          <p>{t('accounts.someoneAskedToTurnOff2')}</p>
          <button type="button" disabled={busy || !token} onClick={cancel}>
            {busy ? t('accounts.cancelling') : t('accounts.cancelTheRequest')}
          </button>
          <FormMessage text={token ? message : t('accounts.thisLinkIsIncomplete')} />
        </>
      )}
      <p>
        <Link to="/login">{t('accounts.backToSignIn')}</Link>
      </p>
    </section>
  )
}
