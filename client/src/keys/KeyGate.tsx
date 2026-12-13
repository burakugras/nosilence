// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { User } from '../api/accounts'
import { checkKeys, useAccountKeys } from './accountKeys'

/**
 * Shown for the moment this device gets the account's keys (ADR 0029, 0032):
 * from the vault or the server's escrow, with nothing asked of the user.
 */
export function KeyGate({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { t } = useTranslation()
  const state = useAccountKeys()
  return (
    <section className="key-gate">
      {state.status === 'failed' ? (
        <>
          <h2>{t('keys.yourMessagesCouldNotBe')}</h2>
          <p className="muted">{t('keys.checkYourConnectionAndTry')}</p>
          <button type="button" onClick={() => void checkKeys(user)}>
            {t('keys.tryAgain')}
          </button>
        </>
      ) : (
        <p role="status">{t('keys.openingYourMessages')}</p>
      )}
      <p>
        <button type="button" className="link-button" onClick={onSignOut}>
          {t('keys.signOut')}
        </button>
      </p>
    </section>
  )
}
