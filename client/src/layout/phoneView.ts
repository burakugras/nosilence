// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a phone is in the app (ADR 0164). One thing fills the screen at a
 * time, so the lists and tabs that stand beside the page elsewhere have an
 * address of their own, `?view=`; a wide window ignores it.
 */
import { cameFrom, navigate } from '../router'

export type PhoneView = 'list' | 'inbox' | 'you'

export const viewOf = (params: URLSearchParams): PhoneView | undefined => {
  const view = params.get('view')
  return view === 'list' || view === 'inbox' || view === 'you' ? view : undefined
}

export const HOME_LIST = '/?view=list'
export const communityList = (id: string) => `/c/${id}?view=list`

/** The list a page belongs to: a community's channels, or Home's. */
export function listFor(path: string) {
  const community = /^\/c\/([^/]+)/.exec(path)?.[1]
  return community ? communityList(community) : HOME_LIST
}

/** Up to the list: the way it was come by, so the system's Back does not loop. */
export function goUp(path: string) {
  const list = listFor(path)
  if (cameFrom() === list) window.history.back()
  else navigate(list, { replace: true })
}

const LAST = 'nosilence.phone-community'

/** The community the Communities tab opens: the last one visited. */
export function rememberCommunity(id: string) {
  try {
    sessionStorage.setItem(LAST, id)
  } catch {
    // Not kept: the first community then.
  }
}

export function lastCommunity(ids: string[]) {
  try {
    const last = sessionStorage.getItem(LAST)
    if (last && ids.includes(last)) return last
  } catch {
    // As if there were none.
  }
  return ids[0]
}
