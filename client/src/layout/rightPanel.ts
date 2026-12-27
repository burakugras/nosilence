// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One panel on the right (ADR 0092). A community's search results, Saved and
 * the inbox (and the media gallery, ADR 0162) take the members column's place; a thread opens beside the
 * channel. Both at once left the channel about 230px wide at 1280, so the
 * newest wins: while one of the first three shows, the thread waits hidden
 * (and comes back when it closes), and opening a thread closes them.
 */
import { setInboxOpen, useInboxOpen } from '../inbox/inboxStore'
import { setMediaOpen, useMediaShown } from '../media/mediaStore'
import { setSavedOpen, useSavedOpen } from '../saved/savedStore'
import { closeSearch, useSearch } from '../search/searchStore'

/** Whether search results, Saved or the inbox show beside this community's channel. */
export function useRightPanelOpen(communityId: string) {
  const saved = useSavedOpen()
  const inbox = useInboxOpen()
  const search = useSearch()
  const media = useMediaShown()
  return (
    saved ||
    inbox ||
    media ||
    (search?.scope.kind === 'community' && search.scope.id === communityId)
  )
}

/** Closes whatever is there: a thread is opening, or another panel. */
export function closeRightPanels() {
  setSavedOpen(false)
  setInboxOpen(false)
  setMediaOpen(false)
  closeSearch()
}
