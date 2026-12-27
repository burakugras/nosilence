// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setMediaOpen } from '../media/mediaStore'
import { setSavedOpen } from '../saved/savedStore'
import { usePhone } from '../ui/phone'
import { closeSearch } from '../search/searchStore'
import { Icon } from '../ui/Icon'
import { setInboxOpen, useInboxCount, useInboxOpen } from './inboxStore'

/** Opens and closes the inbox (ADR 0049) from any page's header, with what is new. */
export function InboxButton() {
  const { t } = useTranslation()
  const open = useInboxOpen()
  const count = useInboxCount()
  // A tab of its own there (ADR 0164).
  if (usePhone()) return null
  return (
    <button
      type="button"
      className="panel-toggle icon-button inbox-button"
      aria-label={count > 0 ? t('inbox.inboxNew', { count }) : t('inbox.inbox')}
      aria-pressed={open}
      title={t('inbox.inbox')}
      onClick={() => {
        closeSearch()
        setSavedOpen(false)
        setMediaOpen(false)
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
