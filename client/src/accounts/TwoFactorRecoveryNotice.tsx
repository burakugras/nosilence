// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { twoFactorStatus } from '../api/accountSecurity'
import { useUserEvents } from '../gateway/userLive'
import { openUserSettings } from '../settings/settingsDialog'
import { formatDateTime } from '../ui/dates'

/**
 * On every page of a signed-in device: a request to turn two-step
 * verification off waits (ADR 0062). The owner sees it at once and can
 * cancel it in Settings > Security.
 */
export function TwoFactorRecoveryNotice() {
  const { t } = useTranslation()
  const [at, setAt] = useState<string | null>(null)

  useEffect(() => {
    twoFactorStatus()
      .then((s) => setAt(s.recovery_at))
      .catch(() => undefined)
  }, [])
  useUserEvents((event, payload) => {
    if (event === 'two_factor_recovery')
      setAt((payload as { recovery_at: string | null }).recovery_at)
  })

  if (!at) return null
  return (
    <div className="banner danger-banner" role="region" aria-label={t('accounts.accountSecurity')}>
      <p>
        <Trans
          i18nKey="accounts.someoneAsked"
          values={{ at: formatDateTime(at) }}
          components={{ strong: <strong /> }}
        />
      </p>
      <button type="button" onClick={() => openUserSettings('security')}>
        {t('accounts.reviewInSettings')}
      </button>
    </div>
  )
}
