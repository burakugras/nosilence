// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setInboxOpen } from '../inbox/inboxStore'
import { setMediaOpen } from '../media/mediaStore'
import { closeSearch } from '../search/searchStore'
import { Icon } from '../ui/Icon'
import { setSavedOpen, useSavedOpen } from './savedStore'

/** Opens and closes the saved messages (ADR 0043), from any page's header. */
export function SavedButton() {
  const { t } = useTranslation()
  const open = useSavedOpen()
  return (
    <button
      type="button"
      className="panel-toggle icon-button"
      aria-label={t('saved.savedMessages')}
      aria-pressed={open}
      title={t('saved.savedMessages')}
      onClick={() => {
        closeSearch()
        setInboxOpen(false)
        setMediaOpen(false)
        setSavedOpen(!open)
      }}
    >
      <Icon name="bookmark" />
    </button>
  )
}
