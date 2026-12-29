// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { toggleHelp } from './helpStore'

/** The help's button, by the app's name (F1 too). */
export function HelpButton() {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="icon-button help-button"
      aria-label={t('help.openHelp')}
      title={t('help.openHelp')}
      aria-keyshortcuts="F1"
      onClick={toggleHelp}
    >
      <Icon name="help" />
    </button>
  )
}
