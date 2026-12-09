// SPDX-License-Identifier: AGPL-3.0-only
import { setInboxOpen } from '../inbox/inboxStore'
import { closeSearch } from '../search/searchStore'
import { Icon } from '../ui/Icon'
import { setSavedOpen, useSavedOpen } from './savedStore'

/** Opens and closes the saved messages (ADR 0043), from any page's header. */
export function SavedButton() {
  const open = useSavedOpen()
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Saved messages"
      aria-pressed={open}
      title="Saved messages"
      onClick={() => {
        closeSearch()
        setInboxOpen(false)
        setSavedOpen(!open)
      }}
    >
      <Icon name="bookmark" />
    </button>
  )
}
