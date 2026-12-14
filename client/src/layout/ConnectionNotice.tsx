// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useConnectionLost } from '../gateway/connection'

/**
 * A calm pill at the top while the server cannot be reached (ADR 0101):
 * "You are offline" or "Reconnecting…". Gone as soon as it is back.
 */
export function ConnectionNotice() {
  const { t } = useTranslation()
  const lost = useConnectionLost()
  return (
    <div className="connection-notice-slot" role="status" aria-live="polite">
      {lost && (
        <p className={`connection-notice ${lost}`}>
          <span className="connection-dot" aria-hidden="true" />
          {lost === 'offline' ? t('layout.youAreOffline') : t('layout.reconnecting')}
        </p>
      )}
    </div>
  )
}
