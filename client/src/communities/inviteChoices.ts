// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'

/** How long an invite lasts, the choices offered. */
export const LIFETIMES = [1, 24, 168, 720].map((hours) => ({
  hours,
  // Getters: the words follow the language at the time they are shown.
  get label() {
    return hours < 24
      ? t('communities.lifetimeHours', { count: hours })
      : t('communities.lifetimeDays', { count: hours / 24 })
  },
}))

export const USES = [1, 5, 25, null].map((value) => ({
  value,
  get label() {
    return value ? t('communities.usesCount', { count: value }) : t('communities.noLimit')
  },
}))
