// SPDX-License-Identifier: AGPL-3.0-only
import { t as translate } from '../i18n'

const DESKTOP = 'Nosilence app'

/**
 * The server keeps a session's device as English words, "Chrome on Windows"
 * or "Nosilence app on Windows" (ADR 0091): shown in the user's language.
 */
export function deviceLabel(device: string | null | undefined) {
  if (!device) return null
  const app = (name: string) => (name === DESKTOP ? translate('accounts.desktopApp') : name)
  const parts = /^(.+) on (.+)$/.exec(device)
  return parts ? translate('accounts.deviceOn', { app: app(parts[1]), os: parts[2] }) : app(device)
}
