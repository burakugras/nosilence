// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Moving through messages with the keyboard (ADR 0086). The list is one stop
 * for Tab: the message last in use (else the newest) takes the focus, and the
 * arrow keys move it. The work is done on the page's elements, not through
 * state, so moving does not draw the messages again.
 */
import type { KeyboardEvent } from 'react'

const ROW = 'li[data-message-id]'

/** The message rows in a list, in order. */
export const rowsIn = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLElement>(`:scope > ${ROW}`),
]

function applyStop(list: HTMLElement, row: HTMLElement) {
  for (const r of rowsIn(list)) r.tabIndex = r === row ? 0 : -1
}

/** Makes `row` the list's one stop for Tab, as the reader's choice. */
export function setTabStop(list: HTMLElement, row: HTMLElement) {
  list.dataset.stop = row.dataset.messageId
  applyStop(list, row)
}

/** Keeps one stop after the messages change: the one the reader was on, else the newest. */
export function keepTabStop(list: HTMLElement) {
  const rows = rowsIn(list)
  if (rows.length === 0) return
  const chosen = rows.find((r) => r.dataset.messageId === list.dataset.stop)
  applyStop(list, chosen ?? rows[rows.length - 1])
}

export type MessageKeyActions = {
  /** Answers the message (R). */
  reply: (id: string) => void
  /** Edits the message if it is the reader's own (E). */
  edit: (id: string) => void
  /** Back to the message box (Escape, Tab); false when there is none to write in. */
  toComposer: () => boolean
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input, textarea, [tabindex]:not([tabindex="-1"])'

function moveTo(list: HTMLElement, row: HTMLElement | undefined) {
  if (!row) return
  setTabStop(list, row)
  row.focus()
  row.scrollIntoView?.({ block: 'nearest' })
}

/** Handles a key pressed in a message list; returns whether it was used. */
export function onMessageKey(
  e: KeyboardEvent<HTMLElement>,
  list: HTMLElement,
  actions: MessageKeyActions,
): boolean {
  if (e.defaultPrevented || e.nativeEvent.isComposing) return false
  const target = e.target as HTMLElement
  const row = target.closest<HTMLElement>(ROW)
  if (!row || !list.contains(row)) return false
  const take = (run: () => void) => {
    e.preventDefault()
    e.stopPropagation()
    run()
    return true
  }

  // Inside a message: Escape goes back to it; ←/→ move along its tools.
  if (target !== row) {
    if (target.matches('input, textarea, [contenteditable="true"]')) return false
    if (e.key === 'Escape') return take(() => row.focus())
    const tools = target.closest('.message-actions')
    if (tools && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const buttons = [...tools.querySelectorAll<HTMLElement>('button:not([disabled])')]
      const at = buttons.indexOf(target)
      const next =
        buttons[(at + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]
      return take(() => next?.focus())
    }
    return false
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return false
  const rows = rowsIn(list)
  const at = rows.indexOf(row)
  const id = row.dataset.messageId ?? ''
  switch (e.key) {
    case 'ArrowUp':
      return take(() => moveTo(list, rows[at - 1]))
    case 'ArrowDown':
      return take(() => moveTo(list, rows[at + 1]))
    case 'Home':
      return take(() => moveTo(list, rows[0]))
    case 'End':
      return take(() => moveTo(list, rows[rows.length - 1]))
    case 'Enter': {
      const first =
        row.querySelector<HTMLElement>('.message-actions button:not([disabled])') ??
        row.querySelector<HTMLElement>(FOCUSABLE)
      return first ? take(() => first.focus()) : false
    }
    case 'Escape':
    case 'Tab':
      // The list is one stop: Tab goes on to the message box, when there is one.
      if (e.shiftKey || !actions.toComposer()) return false
      e.preventDefault()
      return true
  }
  if (e.shiftKey) return false
  switch (e.key.toLowerCase()) {
    case 'r':
      return take(() => actions.reply(id))
    case 'e':
      return take(() => actions.edit(id))
  }
  return false
}
