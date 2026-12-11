// SPDX-License-Identifier: AGPL-3.0-only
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
  return (
    <span
      className="verified-shield"
      role="img"
      aria-label={`${name} is verified`}
      title="Verified: this is really them"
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
  const verdicts = useCallVerdicts()
  const warned = people.filter((p) => {
    const v = verdicts.get(p.id)
    return v === 'changed' || v === 'unproven'
  })
  if (warned.length === 0) return null
  return (
    <ul className="identity-warnings" aria-label="Identity warnings">
      {warned.map((p) => (
        <li key={p.id} className="identity-warning" role="alert">
          <Icon name="shield" />
          <span>
            {verdicts.get(p.id) === 'changed'
              ? `${p.display_name}'s security code changed. It may be a new device; if you are not sure, verify again.`
              : `${p.display_name} joined from a device that cannot prove it is them.`}
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => void startVerify({ id: p.id, name: p.display_name })}
          >
            Verify again
          </button>
        </li>
      ))}
    </ul>
  )
}

/** In someone's call card: verified, or a way to verify them. */
export function VerifyRow({ person }: { person: Peer }) {
  const identity = useIdentity()
  const verified = useVerified()
  const verdict = useCallVerdicts().get(person.id)
  const [busy, setBusy] = useState(false)
  if (identity !== 'confirmed')
    return (
      <p className="muted verify-row">
        Confirm this device in Settings → Call identity to verify people.
      </p>
    )
  if (verified.has(person.id) && verdict !== 'changed')
    return (
      <div className="verify-row">
        <span className="verify-state">
          <Icon name="shield" /> Verified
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
          Remove
        </button>
      </div>
    )
  return (
    <div className="verify-row">
      <button type="button" className="secondary" onClick={() => void startVerify(person)}>
        <Icon name="shield" /> Verify {person.name}
      </button>
    </div>
  )
}

const FAILED: Record<string, string> = {
  'no identity': 'has no call identity yet: none of their devices is confirmed.',
  unconfirmed: 'cannot be verified from this device: confirm it first in Settings → Call identity.',
  cancelled: 'stopped verifying.',
  timeout: 'did not answer.',
}

/** Both sides of verifying someone. */
export function VerifyDialog() {
  const v = useVerify()
  if (!v) return null
  const name = v.peer.name
  return (
    <Dialog title={`Verify ${name}`} onClose={() => void cancelVerify()}>
      <div className="stack-form verify-dialog">
        {v.phase === 'asked' && (
          <>
            <p>
              {name} wants to verify you, to be sure nobody else joins calls as either of you. Go on
              if you are talking to them now.
            </p>
            <div className="row-buttons">
              <button type="button" onClick={() => void answerVerify()}>
                Go on
              </button>
              <button type="button" className="secondary" onClick={() => void cancelVerify()}>
                Not now
              </button>
            </div>
          </>
        )}
        {v.phase === 'waiting' && (
          <>
            <p>Waiting for {name} to accept on one of their devices…</p>
            <div className="row-buttons">
              <button type="button" className="secondary" onClick={() => void cancelVerify()}>
                Cancel
              </button>
            </div>
          </>
        )}
        {v.phase === 'compare' && v.emoji && (
          <>
            <p>
              Read these to {name}, out loud or in a message. Do they see the same emoji, in the
              same order?
            </p>
            <PairingEmoji emoji={v.emoji} />
            <div className="row-buttons">
              <button type="button" onClick={() => void confirmVerify()}>
                They match
              </button>
              <button type="button" className="secondary" onClick={() => void rejectVerify()}>
                They do not match
              </button>
            </div>
          </>
        )}
        {v.phase === 'verified' && (
          <>
            <p className="identity-status confirmed">
              {name} is verified. A shield shows beside them in calls.
            </p>
            {v.theyConfirmed && <p className="muted">{name} verified you too.</p>}
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                Done
              </button>
            </div>
          </>
        )}
        {v.phase === 'mismatch' && (
          <>
            <p className="form-message">
              The emoji did not match. Someone may be between you and {name}: do not share anything
              private in this call, and try again later.
            </p>
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                Close
              </button>
            </div>
          </>
        )}
        {v.phase === 'failed' && (
          <>
            <p>
              {name} {FAILED[v.reason ?? 'cancelled']}
            </p>
            <div className="row-buttons">
              <button type="button" onClick={closeVerify}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
