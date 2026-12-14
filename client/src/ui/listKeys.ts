// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Arrow keys in the side lists (ADR 0090). A list is one stop for Tab: the
 * item last in use (else the open page's, else the first) takes the focus,
 * ↑/↓ and Home/End move between rows, ←/→ between the controls of a row
 * (a channel and its bell). As with messages (ADR 0086) the work is done on
 * the page's elements, so moving draws nothing again; a watcher keeps the
 * one stop as rows come and go (unread counts, people joining a call).
 */
import { type RefObject, useEffect } from 'react'

/** What the keys move between. Form fields keep their own keys. */
const CELL = 'a[href], button:not([disabled]), [data-keys-cell]'
/** Open cards and menus inside a list are not part of it. */
const OUTSIDE = '[role="dialog"], [role="menu"]'
/** Groups controls into one row; a control outside one is a row by itself. */
const ROW = '[data-keys-row]'

/** The list's controls, in order. */
export function cellsIn(list: HTMLElement) {
  return [...list.querySelectorAll<HTMLElement>(CELL)].filter((el) => {
    const away = el.closest(OUTSIDE)
    return !away || !list.contains(away)
  })
}

/** The list's rows: each a run of controls sharing a row. */
export function rowsIn(list: HTMLElement): HTMLElement[][] {
  const rows: HTMLElement[][] = []
  let last: Element | null = null
  for (const cell of cellsIn(list)) {
    const row = cell.closest(ROW)
    const group = row && list.contains(row) ? row : cell
    if (group === last && rows.length > 0) rows[rows.length - 1].push(cell)
    else rows.push([cell])
    last = group
  }
  return rows
}

const stops = new WeakMap<HTMLElement, HTMLElement>()

/** Gives the list one stop: `wanted` if it is in the list, else the kept one, the open page's, the first. */
export function keepStop(list: HTMLElement, wanted?: HTMLElement) {
  const cells = cellsIn(list)
  if (cells.length === 0) return
  const kept = stops.get(list)
  const stop =
    (wanted && cells.includes(wanted) ? wanted : undefined) ??
    (kept && cells.includes(kept) ? kept : undefined) ??
    cells.find((c) => c.getAttribute('aria-current') === 'page') ??
    cells.find((c) => c.getAttribute('aria-selected') === 'true') ??
    cells[0]
  stops.set(list, stop)
  // The attribute, not the property: a link reads 0 without one, and F6
  // looks for the stop by it.
  for (const c of cells) {
    const want = c === stop ? '0' : '-1'
    if (c.getAttribute('tabindex') !== want) c.setAttribute('tabindex', want)
  }
}

/** Handles a key pressed in a list; returns whether it was used. */
export function onListKey(e: KeyboardEvent, list: HTMLElement): boolean {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)
    return false
  const target = e.target as HTMLElement
  const rows = rowsIn(list)
  const y = rows.findIndex((r) => r.includes(target))
  if (y < 0) return false
  const row = rows[y]
  const x = row.indexOf(target)
  let next: HTMLElement | undefined
  switch (e.key) {
    case 'ArrowUp':
      next = rows[y - 1]?.[0]
      break
    case 'ArrowDown':
      next = rows[y + 1]?.[0]
      break
    case 'Home':
      next = rows[0][0]
      break
    case 'End':
      next = rows[rows.length - 1][0]
      break
    case 'ArrowLeft':
    case 'ArrowRight':
      if (row.length < 2) return false
      next = row[(x + (e.key === 'ArrowRight' ? 1 : -1) + row.length) % row.length]
      break
    default:
      return false
  }
  // At an end the key is still the list's: the page must not scroll instead.
  e.preventDefault()
  if (next && next !== target) {
    keepStop(list, next)
    next.focus()
    next.scrollIntoView?.({ block: 'nearest' })
  }
  return true
}

/** Puts the list's keys on `list`; returns the undo. */
export function attachListKeys(list: HTMLElement) {
  list.dataset.listKeys = ''
  keepStop(list)
  const onKey = (e: KeyboardEvent) => void onListKey(e, list)
  // Clicking or tabbing to a control makes it the stop.
  const onFocus = (e: FocusEvent) => keepStop(list, e.target as HTMLElement)
  const watch = new MutationObserver(() => keepStop(list))
  watch.observe(list, { childList: true, subtree: true, attributeFilter: ['disabled', 'href'] })
  list.addEventListener('keydown', onKey)
  list.addEventListener('focusin', onFocus)
  return () => {
    watch.disconnect()
    list.removeEventListener('keydown', onKey)
    list.removeEventListener('focusin', onFocus)
    delete list.dataset.listKeys
    stops.delete(list)
  }
}

/** Arrow keys for the list in `ref`; `ready` re-attaches when the list first shows. */
export function useListKeys(ref: RefObject<HTMLElement | null>, ready = true) {
  useEffect(() => {
    const list = ref.current
    if (!list || !ready) return
    return attachListKeys(list)
  }, [ref, ready])
}
