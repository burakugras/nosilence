// SPDX-License-Identifier: AGPL-3.0-only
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
    <div className="banner danger-banner" role="region" aria-label="Account security">
      <p>
        <strong>Someone asked to turn off two-step verification on your account.</strong> It can be
        finished after {formatDateTime(at)}. If it was not you, cancel it.
      </p>
      <button type="button" onClick={() => openUserSettings('security')}>
        Review in Settings
      </button>
    </div>
  )
}
