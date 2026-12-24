// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { KEYS, withKeys } from '../shortcuts/keys'
import { Icon } from '../ui/Icon'
import { saveClip, useClipsReady } from './clips'

/** Saves the call's last 30 seconds (ADR 0138), by the voice panel's leave button. */
export function ClipButton() {
  const { t } = useTranslation()
  const ready = useClipsReady()
  const label = withKeys(t('voice.saveTheLast30Seconds'), KEYS.clip)
  return (
    <button
      type="button"
      className="icon-button clip-button"
      aria-label={label}
      title={label}
      disabled={!ready}
      onClick={() => saveClip()}
    >
      <Icon name="clip" />
    </button>
  )
}
