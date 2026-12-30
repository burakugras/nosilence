// SPDX-License-Identifier: AGPL-3.0-only
/** A message's row in the list. */
export const item = (el: HTMLElement, id: string) =>
  el.querySelector<HTMLElement>(`[data-message-id="${id}"]`)

/** True if any part of the message is inside the visible part of the list. */
export function inSight(el: HTMLElement, id: string) {
  const li = item(el, id)
  if (!li) return false
  const top = li.offsetTop - el.offsetTop
  return top < el.scrollTop + el.clientHeight && top + li.offsetHeight > el.scrollTop
}
