// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { closeRightPanels } from '../layout/rightPanel'
import { Icon } from '../ui/Icon'
import { setMediaOpen, useMediaShown } from './mediaStore'

/** Opens and closes the media gallery (ADR 0162), from a channel's or conversation's header. */
export function MediaButton() {
  const { t } = useTranslation()
  const shown = useMediaShown()
  return (
    <button
      type="button"
      className="panel-toggle icon-button"
      aria-label={t('media.mediaAndFiles')}
      aria-pressed={shown}
      title={t('media.mediaAndFiles')}
      onClick={() => {
        closeRightPanels()
        setMediaOpen(!shown)
      }}
    >
      <Icon name="picture" />
    </button>
  )
}
