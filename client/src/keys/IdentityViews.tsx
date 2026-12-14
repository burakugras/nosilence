// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Dialog } from '../ui/Modal'
import { resetIdentity, useIdentity } from './identity'
import {
  PAIRING_EMOJI,
  answerPairing,
  cancelPairing,
  closePairing,
  confirmPairing,
  startPairing,
  usePairing,
} from './pairing'
import { confirmAction } from '../ui/confirm'

/** Seven emoji, with their names to read aloud. */
export function PairingEmoji({ emoji }: { emoji: number[] }) {
  const { t } = useTranslation()
  const named = emoji.map((n) => {
    const entry = PAIRING_EMOJI[n]
    return entry ? [entry[0], t(`keys.emoji_${entry[1]}`)] : ['?', '?']
  })
  return (
    <ol className="pairing-emoji" aria-label={named.map(([, name]) => name).join(', ')}>
      {named.map(([glyph, name], i) => (
        <li key={i} aria-hidden="true">
          <span className="pairing-glyph">{glyph}</span>
          <span className="pairing-name">{name}</span>
        </li>
      ))}
    </ol>
  )
}

/**
 * Settings: whether this device holds the account's call identity (ADR
 * 0050), confirming it from another device, or starting over.
 */
export function IdentitySection() {
  const { t } = useTranslation()
  const state = useIdentity()
  const pairing = usePairing()
  const mine = pairing?.role === 'new' ? pairing : null
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function startOver() {
    if (!(await confirmAction(t('keys.startOverWithANew'), t('accounts.startOver')))) return
    setBusy(true)
    setError(undefined)
    try {
      await resetIdentity()
    } catch {
      setError(t('keys.couldNotStartOverTry'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label={t('keys.callIdentity')} className="stack-form identity-section">
      <h2>{t('keys.callIdentity')}</h2>
      <p className="muted">{t('keys.callsAreEndToEnd')}</p>
      {state === 'checking' && <p className="muted">{t('keys.checking')}</p>}
      {state === 'failed' && <p className="form-message">{t('keys.couldNotCheckThisDevice')}</p>}
      {state === 'confirmed' && (
        <p className="identity-status confirmed">{t('keys.thisDeviceIsConfirmed')}</p>
      )}
      {state === 'unconfirmed' && !mine && (
        <>
          <p className="identity-status unconfirmed">{t('keys.thisDeviceIsNotConfirmed')}</p>
          <div className="row-buttons">
            <button type="button" onClick={() => void startPairing()}>
              {t('keys.confirmFromAnotherDevice')}
            </button>
          </div>
        </>
      )}
      {mine?.phase === 'waiting' && (
        <div className="pairing-box" role="status">
          <p>{t('keys.openNosilenceOnAnotherDevice')}</p>
          <button type="button" className="secondary" onClick={() => void cancelPairing()}>
            {t('keys.cancel')}
          </button>
        </div>
      )}
      {mine?.phase === 'compare' && mine.emoji && (
        <div className="pairing-box" role="status">
          <p>{t('keys.checkThatYourOtherDevice')}</p>
          <PairingEmoji emoji={mine.emoji} />
          <p className="muted">{t('keys.thenConfirmOnTheOther')}</p>
          <button type="button" className="secondary" onClick={() => void cancelPairing()}>
            {t('keys.cancel')}
          </button>
        </div>
      )}
      {mine?.phase === 'done' && (
        <p className="identity-status confirmed" role="status">
          {t('keys.confirmedThisDeviceNowProves')}{' '}
          <button type="button" className="link-button" onClick={closePairing}>
            {t('keys.ok')}
          </button>
        </p>
      )}
      {mine?.phase === 'failed' && (
        <p className="form-message" role="status">
          {t('keys.theOtherDeviceDidNot')}{' '}
          <button type="button" className="link-button" onClick={() => void startPairing()}>
            {t('keys.tryAgain')}
          </button>
        </p>
      )}
      {(state === 'confirmed' || state === 'unconfirmed') && (
        <details className="identity-reset">
          <summary>{t('keys.lostYourOtherDevices')}</summary>
          <p className="muted">{t('keys.startOverWithANew2')}</p>
          <button type="button" className="danger" disabled={busy} onClick={() => void startOver()}>
            {t('keys.startOverWithANew3')}
          </button>
          {error && <p className="form-message">{error}</p>}
        </details>
      )}
    </section>
  )
}

/** On a confirmed device: another of the user's devices asks to be confirmed. */
export function PairingDialog() {
  const { t } = useTranslation()
  const pairing = usePairing()
  if (pairing?.role !== 'existing') return null
  return (
    <Dialog title={t('keys.confirmANewDevice')} onClose={() => void cancelPairing()}>
      {pairing.phase === 'asked' && (
        <div className="stack-form">
          <p>{t('keys.oneOfYourDevicesAsks')}</p>
          <div className="row-buttons">
            <button type="button" onClick={() => void answerPairing()}>
              {t('keys.goOn')}
            </button>
            <button type="button" className="secondary" onClick={() => void cancelPairing()}>
              {t('keys.notMe')}
            </button>
          </div>
        </div>
      )}
      {pairing.phase === 'compare' && pairing.emoji && (
        <div className="stack-form">
          <p>{t('keys.doesYourNewDeviceShow')}</p>
          <PairingEmoji emoji={pairing.emoji} />
          <div className="row-buttons">
            <button type="button" onClick={() => void confirmPairing()}>
              {t('keys.theyMatch')}
            </button>
            <button type="button" className="secondary" onClick={() => void cancelPairing()}>
              {t('keys.theyDoNotMatch')}
            </button>
          </div>
        </div>
      )}
      {pairing.phase === 'done' && (
        <div className="stack-form">
          <p>{t('keys.theNewDeviceIsConfirmed')}</p>
          <div className="row-buttons">
            <button type="button" onClick={closePairing}>
              {t('keys.done')}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
