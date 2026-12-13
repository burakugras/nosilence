// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { Dialog } from '../ui/Modal'
import { useCallVerdicts } from './callIdentity'
import { useIdentity } from './identity'
import { PairingEmoji } from './IdentityViews'
import { forgetVerified, useVerified } from './verified'
import {
  answerVerify,
  cancelVerify,
  closeVerify,
  confirmVerify,
  rejectVerify,
  startVerify,
  useVerify,
  type Peer,
} from './verify'

/** A green shield beside someone the user verified, in a call (ADR 0050). */
export function VerifiedShield({ name }: { name: string }) {
  const { t } = useTranslation()
  return (
    <span
      className="verified-shield"
      role="img"
      aria-label={t('keys.isVerified', { name })}
      title={t('keys.verifiedThisIsReallyThem')}
    >
      <Icon name="shield" />
    </span>
  )
}

/**
 * Above the people in a call: someone the user verified joined with another
 * key, or from a device that cannot prove it is them. The call goes on
 * (Burak's choice 4A).
 */
export function CallIdentityWarnings({
  people,
}: {
  people: { id: string; display_name: string }[]
}) {
  const { t } = useTranslation()
  const verdicts = useCallVerdicts()
  const warned = people.filter((p) => {
    const v = verdicts.get(p.id)
    return v === 'changed' || v === 'unproven'
  })
  if (warned.length === 0) return null
  return (
    <ul className="identity-warnings" aria-label={t('keys.identityWarnings')}>
      {warned.map((p) => (
        <li key={p.id} className="identity-warning" role="alert">
          <Icon name="shield" />
          <span>
            {verdicts.get(p.id) === 'changed'
              ? t('keys.sSecurityCodeChangedIt', { displayName: p.display_name })
              : t('keys.joinedFromADeviceThat', { displayName: p.display_name })}
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => void startVerify({ id: p.id, name: p.display_name })}
          >
            {t('keys.verifyAgain')}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** In someone's call card: verified, or a way to verify them. */
export function VerifyRow({ person }: { person: Peer }) {
  const { t } = useTranslation()
  const identity = useIdentity()
  const verified = useVerified()
  const verdict = useCallVerdicts().get(person.id)
  const [busy, setBusy] = useState(false)
  if (identity !== 'confirmed')
    return <p className="muted verify-row">{t('keys.confirmThisDeviceInSettings')}</p>
  if (verified.has(person.id) && verdict !== 'changed')
    return (
      <div className="verify-row">
        <span className="verify-state">
          <Icon name="shield" /> {t('keys.verified')}
        </span>
        <button
          type="button"
          className="link-button"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void forgetVerified(person.id).finally(() => setBusy(false))
          }}
        >
          {t('keys.remove')}
        </button>
      </div>
    )
  return (
    <div className="verify-row">
      <button type="button" className="secondary" onClick={() => void startVerify(person)}>
        <Icon name="shield" /> {t('keys.verify', { name: person.name })}
      </button>
    </div>
  )
}

const FAILED = {
  'no identity': 'keys.failed_noIdentity',
  unconfirmed: 'keys.failed_unconfirmed',
  cancelled: 'keys.failed_cancelled',
  timeout: 'keys.failed_timeout',
} as const

/** Both sides of verifying someone. */
export function VerifyDialog() {
  const { t } = useTranslation()
  const v = useVerify()
  if (!v) return null
  const name = v.peer.name
  return (
    <Dialog title={t('keys.verify', { name })} onClose={() => void cancelVerify()}>
      <div className="stack-form verify-dialog">
        {v.phase === 'asked' && (
          <>
            <p>{t('keys.wantsToVerifyYouTo', { name })}</p>
            <div className="row-buttons">
              <button type="button" onClick={() => void answerVerify()}>
                {t('keys.goOn')}
              </button>
              <button type="button" className="secondary" onClick={() => void cancelVerify()}>
                {t('keys.notNow')}
              </button>
            </div>
          </>
        )}
        {v.phase === 'waiting' && (
          <>
            <p>{t('keys.waitingForToAcceptOn', { name })}</p>
            <div className="row-buttons">
              <button type="button" className="secondary" onClick={() => void cancelVerify()}>
                {t('keys.cancel')}
              </button>
            </div>
          </>
        )}
        {v.phase === 'compare' && v.emoji && (
          <>
            <p>{t('keys.readTheseToOutLoud', { name })}</p>
            <PairingEmoji emoji={v.emoji} />
            <div className="row-buttons">
              <button type="button" onClick={() => void confirmVerify()}>
                {t('keys.theyMatch')}
              </button>
              <button type="button" className="secondary" onClick={() => void rejectVerify()}>
                {t('keys.theyDoNotMatch')}
              </button>
            </div>
          </>
        )}
        {v.phase === 'verified' && (
          <>
            <p className="identity-status confirmed">
              {t('keys.isVerifiedAShieldShows', { name })}
            </p>
            {v.theyConfirmed && <p className="muted">{t('keys.verifiedYouToo', { name })}</p>}
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                {t('keys.done')}
              </button>
            </div>
          </>
        )}
        {v.phase === 'mismatch' && (
          <>
            <p className="form-message">{t('keys.theEmojiDidNotMatch', { name })}</p>
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                {t('keys.close')}
              </button>
            </div>
          </>
        )}
        {v.phase === 'failed' && (
          <>
            <p>{t(FAILED[v.reason ?? 'cancelled'], { name })}</p>
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                {t('keys.close')}
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
