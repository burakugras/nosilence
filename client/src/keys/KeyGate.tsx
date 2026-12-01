// SPDX-License-Identifier: AGPL-3.0-only
import type { User } from '../api/accounts'
import { checkKeys, useAccountKeys } from './accountKeys'

/**
 * Shown for the moment this device gets the account's keys (ADR 0029, 0032):
 * from the vault or the server's escrow, with nothing asked of the user.
 */
export function KeyGate({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const state = useAccountKeys()
  return (
    <section className="key-gate">
      {state.status === 'failed' ? (
        <>
          <h2>Your messages could not be opened</h2>
          <p className="muted">Check your connection and try again.</p>
          <button type="button" onClick={() => void checkKeys(user)}>
            Try again
          </button>
        </>
      ) : (
        <p role="status">Opening your messages…</p>
      )}
      <p>
        <button type="button" className="link-button" onClick={onSignOut}>
          Sign out
        </button>
      </p>
    </section>
  )
}
