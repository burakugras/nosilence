// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { askWebNotificationPermission, webNotificationPermission } from '../platform'

const DISMISSED_KEY = 'nosilence.notificationPrompt'

function dismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === 'dismissed'
  } catch {
    return true
  }
}

/**
 * Web, once (ADR 0018): offers browser notifications until the user answers.
 * The browser's own question appears only after "Turn on" is clicked.
 */
export function NotificationPrompt() {
  const { t } = useTranslation()
  const [hidden, setHidden] = useState(
    () => dismissed() || webNotificationPermission() !== 'default',
  )
  if (hidden) return null

  const close = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, 'dismissed')
    } catch {
      // Private mode: it shows again next time.
    }
    setHidden(true)
  }

  return (
    <div
      className="notification-prompt"
      role="region"
      aria-label={t('notifications.notifications')}
    >
      <span>{t('notifications.getANotificationForNew')}</span>
      <button type="button" onClick={() => void askWebNotificationPermission().finally(close)}>
        {t('notifications.turnOn')}
      </button>
      <button type="button" className="secondary" onClick={close}>
        {t('notifications.notNow')}
      </button>
    </div>
  )
}
