// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { User } from '../api/accounts'
import { setHelpOpen } from '../help/helpStore'
import { setSavedOpen } from '../saved/savedStore'
import { openUserSettings } from '../settings/settingsDialog'
import { Icon, type IconName } from '../ui/Icon'
import { UserPanel } from './UserPanel'
import { VoicePanel } from './VoicePanel'

/** A phone's "You" tab (ADR 0164): what the foot of the sidebar has elsewhere. */
export function YouPage({ user }: { user: User }) {
  const { t } = useTranslation()
  const rows: [IconName, string, () => void][] = [
    ['bookmark', t('saved.savedMessages'), () => setSavedOpen(true)],
    ['gear', t('layout.settings'), () => openUserSettings()],
    ['help', t('phone.help'), () => setHelpOpen(true)],
  ]
  return (
    <div className="you-page">
      <UserPanel user={user} />
      <VoicePanel />
      <ul className="plain-list">
        {rows.map(([icon, name, open]) => (
          <li key={icon}>
            <button type="button" className="you-row" onClick={open}>
              <Icon name={icon} />
              {name}
              <Icon name="chevron" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
