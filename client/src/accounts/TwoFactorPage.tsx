// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { Trans, useTranslation } from 'react-i18next'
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
  ready: new Date(at).getTime() <= serverNow(),
})

/** The code from the authenticator app, or a recovery code (ADR 0058). */
export function TwoFactorPage({
  pending,
  onSignedIn,
  verify = verifyTwoFactor,
  requestRecovery = requestTwoFactorRecovery,
  finishRecovery = finishTwoFactorRecovery,
}: Props) {
  const { t } = useTranslation()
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
        code: code.trim()
          ? undefined
          : recovery
            ? t('accounts.enterARecoveryCode')
            : t('accounts.enterTheCode'),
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
        <h2>{t('accounts.twoStepVerification')}</h2>
        <FormMessage text={message} />
        <button type="button" onClick={startOver}>
          {t('accounts.signInAgain')}
        </button>
      </section>
    )

  if (lost?.kind === 'ask' || lost?.kind === 'sent')
    return (
      <section>
        <h2>{t('accounts.lostYourAuthenticator')}</h2>
        {lost.kind === 'sent' ? (
          <p role="status">{t('accounts.checkYourEmailOpenThe')}</p>
        ) : (
          <>
            <p>{t('accounts.ifYouLostBothYour')}</p>
            <button type="button" disabled={busy} onClick={askForLink}>
              {busy ? t('accounts.sending') : t('accounts.emailMeALink')}
            </button>
            <FormMessage text={message} />
          </>
        )}
        <p>
          <button type="button" className="link-button" onClick={() => setLost(null)}>
            {t('accounts.backToTheCode')}
          </button>
        </p>
      </section>
    )

  const ready = lost?.kind === 'waiting' && lost.ready

  return (
    <section>
      <h2>{t('accounts.twoStepVerification')}</h2>
      {lost?.kind === 'waiting' && (
        <div className="banner inline" role="status">
          {ready ? (
            <>
              <p>{t('accounts.theWaitingTimeToTurn')}</p>
              <button type="button" disabled={busy} onClick={finish}>
                {busy ? t('accounts.turningOff') : t('accounts.turnItOffAndSign')}
              </button>
            </>
          ) : (
            <p>
              <Trans
                i18nKey="accounts.requestWaiting"
                values={{ at: formatDateTime(lost.at) }}
                components={{ strong: <strong /> }}
              />
            </p>
          )}
        </div>
      )}
      <p className="muted">
        {recovery ? t('accounts.typeOneOfTheRecovery') : t('accounts.openYourAuthenticatorAppAnd')}
      </p>
      <form className="stack-form" onSubmit={submit} noValidate>
        <Field
          label={recovery ? t('accounts.recoveryCode') : t('accounts.code')}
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
          {busy ? t('accounts.checking') : t('accounts.verify')}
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
          {recovery ? t('accounts.useTheAuthenticatorApp') : t('accounts.useARecoveryCode')}
        </button>{' '}
        ·{' '}
        {!lost && (
          <>
            <button type="button" className="link-button" onClick={() => setLost({ kind: 'ask' })}>
              {t('accounts.lostBoth')}
            </button>{' '}
            ·{' '}
          </>
        )}
        <button type="button" className="link-button" onClick={startOver}>
          {t('accounts.startOver')}
        </button>
      </p>
    </section>
  )
}
