// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setSavedOpen } from '../saved/savedStore'
import { closeSearch } from '../search/searchStore'
import { Icon } from '../ui/Icon'
import { setInboxOpen, useInboxCount, useInboxOpen } from './inboxStore'

/** Opens and closes the inbox (ADR 0049) from any page's header, with what is new. */
export function InboxButton() {
  const { t } = useTranslation()
  const open = useInboxOpen()
  const count = useInboxCount()
  return (
    <button
      type="button"
      className="icon-button inbox-button"
      aria-label={count > 0 ? t('inbox.inboxNew', { count }) : t('inbox.inbox')}
      aria-pressed={open}
      title={t('inbox.inbox')}
      onClick={() => {
        closeSearch()
        setSavedOpen(false)
        setInboxOpen(!open)
      }}
    >
      <Icon name="at" />
      {count > 0 && (
        <span className="inbox-badge" aria-hidden="true">
          {count > 98 ? '99+' : count}
        </span>
      )}
    </button>
  )
}
