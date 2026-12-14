// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's areas F6 and Shift+F6 step through (ADR 0086): the community
 * list, the channel list, the messages, the message box and the members.
 * An area is an element with `data-region`; one that holds others (the main
 * column around the messages and the box) only counts when it holds none.
 */
import type { Step } from './navigation'

const REGION = '[data-region]'
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const shown = (el: Element) => el.getClientRects().length > 0

/** The areas on the page now, in document order, outside any open window. */
export function regions(root: ParentNode = document): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(REGION)].filter(
    (el) => shown(el) && !el.closest('[aria-modal="true"]'),
  )
  return all.filter((el) => !all.some((other) => other !== el && el.contains(other)))
}

/** Focuses an area at its most useful place: the message or page in use, else its first control. */
export function focusRegion(region: HTMLElement) {
  const target =
    (region.matches(FOCUSABLE) ? region : null) ??
    region.querySelector<HTMLElement>('[data-message-id][tabindex="0"]') ??
    // A side list's one stop (ADR 0090).
    region.querySelector<HTMLElement>('[data-list-keys] [tabindex="0"]') ??
    [...region.querySelectorAll<HTMLElement>('[aria-current="page"]')].find(
      (el) => el.matches(FOCUSABLE) && shown(el),
    ) ??
    [...region.querySelectorAll<HTMLElement>(FOCUSABLE)].find(shown)
  if (target) return target.focus()
  // Nothing to press here: the area itself takes the focus.
  if (!region.hasAttribute('tabindex')) region.tabIndex = -1
  region.focus()
}

/** Moves the focus to the next (or previous) area, going round. */
export function stepRegion(step: Step, root: ParentNode = document) {
  const list = regions(root)
  if (list.length === 0) return
  const active = document.activeElement
  const at = list.findIndex((el) => active instanceof Node && el.contains(active))
  const next =
    at === -1
      ? list[step === 1 ? 0 : list.length - 1]
      : list[(at + step + list.length) % list.length]
  focusRegion(next)
}

/** "Skip to content": the first area in the main column. */
export function skipToContent(main: HTMLElement | null) {
  if (!main) return
  const first = regions(main)[0]
  if (first) focusRegion(first)
  else focusRegion(main)
}
