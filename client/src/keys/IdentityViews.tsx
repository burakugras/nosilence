// SPDX-License-Identifier: AGPL-3.0-only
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

/** Seven emoji, with their names to read aloud. */
export function PairingEmoji({ emoji }: { emoji: number[] }) {
  const named = emoji.map((n) => PAIRING_EMOJI[n] ?? ['?', '?'])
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
  const state = useIdentity()
  const pairing = usePairing()
  const mine = pairing?.role === 'new' ? pairing : null
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function startOver() {
    if (
      !window.confirm(
        'Start over with a new call identity? People who verified you will see that it changed, and your other devices will need to be confirmed again.',
      )
    )
      return
    setBusy(true)
    setError(undefined)
    try {
      await resetIdentity()
    } catch {
      setError('Could not start over. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Call identity" className="stack-form identity-section">
      <h2>Call identity</h2>
      <p className="muted">
        Calls are end-to-end encrypted. Your call identity lets this device prove in every call that
        it is really you, so nobody, not even our server, can join as you. It is kept on your
        devices and in your password vault, never by the server. Text messages are encrypted with
        keys the server can recover.
      </p>
      {state === 'checking' && <p className="muted">Checking…</p>}
      {state === 'failed' && (
        <p className="form-message">Could not check this device. Reload to try again.</p>
      )}
      {state === 'confirmed' && (
        <p className="identity-status confirmed">This device is confirmed.</p>
      )}
      {state === 'unconfirmed' && !mine && (
        <>
          <p className="identity-status unconfirmed">
            This device is not confirmed yet. It still joins calls, but cannot prove it is you.
          </p>
          <div className="row-buttons">
            <button type="button" onClick={() => void startPairing()}>
              Confirm from another device
            </button>
          </div>
        </>
      )}
      {mine?.phase === 'waiting' && (
        <div className="pairing-box" role="status">
          <p>
            Open Nosilence on another device where you are signed in. It will ask whether to confirm
            this one.
          </p>
          <button type="button" className="secondary" onClick={() => void cancelPairing()}>
            Cancel
          </button>
        </div>
      )}
      {mine?.phase === 'compare' && mine.emoji && (
        <div className="pairing-box" role="status">
          <p>Check that your other device shows the same emoji, in the same order:</p>
          <PairingEmoji emoji={mine.emoji} />
          <p className="muted">Then confirm on the other device.</p>
          <button type="button" className="secondary" onClick={() => void cancelPairing()}>
            Cancel
          </button>
        </div>
      )}
      {mine?.phase === 'done' && (
        <p className="identity-status confirmed" role="status">
          Confirmed. This device now proves it is you in calls.{' '}
          <button type="button" className="link-button" onClick={closePairing}>
            OK
          </button>
        </p>
      )}
      {mine?.phase === 'failed' && (
        <p className="form-message" role="status">
          The other device did not confirm this one.{' '}
          <button type="button" className="link-button" onClick={() => void startPairing()}>
            Try again
          </button>
        </p>
      )}
      {(state === 'confirmed' || state === 'unconfirmed') && (
        <details className="identity-reset">
          <summary>Lost your other devices?</summary>
          <p className="muted">
            Start over with a new call identity. Your messages stay; people who verified you will
            see that your identity changed.
          </p>
          <button type="button" className="danger" disabled={busy} onClick={() => void startOver()}>
            Start over with a new identity
          </button>
          {error && <p className="form-message">{error}</p>}
        </details>
      )}
    </section>
  )
}

/** On a confirmed device: another of the user's devices asks to be confirmed. */
export function PairingDialog() {
  const pairing = usePairing()
  if (pairing?.role !== 'existing') return null
  return (
    <Dialog title="Confirm a new device" onClose={() => void cancelPairing()}>
      {pairing.phase === 'asked' && (
        <div className="stack-form">
          <p>
            One of your devices asks to be confirmed for calls. Go on only if you are setting up a
            device yourself right now.
          </p>
          <div className="row-buttons">
            <button type="button" onClick={() => void answerPairing()}>
              Go on
            </button>
            <button type="button" className="secondary" onClick={() => void cancelPairing()}>
              Not me
            </button>
          </div>
        </div>
      )}
      {pairing.phase === 'compare' && pairing.emoji && (
        <div className="stack-form">
          <p>Does your new device show the same emoji, in the same order?</p>
          <PairingEmoji emoji={pairing.emoji} />
          <div className="row-buttons">
            <button type="button" onClick={() => void confirmPairing()}>
              They match
            </button>
            <button type="button" className="secondary" onClick={() => void cancelPairing()}>
              They do not match
            </button>
          </div>
        </div>
      )}
      {pairing.phase === 'done' && (
        <div className="stack-form">
          <p>The new device is confirmed.</p>
          <div className="row-buttons">
            <button type="button" onClick={closePairing}>
              Done
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
