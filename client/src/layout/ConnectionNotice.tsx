// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useConnectionLost } from '../gateway/connection'

/**
 * A calm pill at the top while the server cannot be reached (ADR 0101):
 * "You are offline" or "Reconnecting…". Gone as soon as it is back.
 * Meanwhile the page is marked (`data-connection="lost"` on <html>), so who
 * is online shows as unknown rather than stale (ADR 0102).
 */
export function ConnectionNotice() {
  const { t } = useTranslation()
  const lost = useConnectionLost()
  useEffect(() => {
    const root = document.documentElement
    if (lost) root.dataset.connection = 'lost'
    else delete root.dataset.connection
    return () => {
      delete root.dataset.connection
    }
  }, [lost])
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
