// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One panel on the right (ADR 0092). A community's search results, Saved and
 * the inbox take the members column's place; a thread opens beside the
 * channel. Both at once left the channel about 230px wide at 1280, so the
 * newest wins: while one of the first three shows, the thread waits hidden
 * (and comes back when it closes), and opening a thread closes them.
 */
import { setInboxOpen, useInboxOpen } from '../inbox/inboxStore'
import { setSavedOpen, useSavedOpen } from '../saved/savedStore'
import { closeSearch, useSearch } from '../search/searchStore'

/** Whether search results, Saved or the inbox show beside this community's channel. */
export function useRightPanelOpen(communityId: string) {
  const saved = useSavedOpen()
  const inbox = useInboxOpen()
  const search = useSearch()
  return saved || inbox || (search?.scope.kind === 'community' && search.scope.id === communityId)
}

/** Closes search results, Saved and the inbox: a thread is opening. */
export function closeRightPanels() {
  setSavedOpen(false)
  setInboxOpen(false)
  closeSearch()
}
