// SPDX-License-Identifier: AGPL-3.0-only
import { useSyncExternalStore } from 'react'

/** A question waiting in the app's own confirm dialog (ADR 0097). */
export type Question = {
  /** The question, with what follows from it: "Delete this message?" */
  text: string
  /** The button that does it, in words: "Delete". */
  action: string
  /** Red when it removes or ends something (the default). */
  danger: boolean
  answer: (yes: boolean) => void
}

let open: Question | null = null
const listeners = new Set<() => void>()

function show(next: Question | null) {
  open = next
  for (const l of listeners) l()
}

/**
 * Asks in the app's own dialog (ADR 0097), not the browser's: true when the
 * person chose `action`, false on Cancel, Escape or a click outside. A second
 * question answers the first with false.
 */
export function confirmAction(
  text: string,
  action: string,
  { danger = true }: { danger?: boolean } = {},
): Promise<boolean> {
  open?.answer(false)
  return new Promise((resolve) => {
    const question: Question = {
      text,
      action,
      danger,
      answer: (yes) => {
        if (open === question) show(null)
        resolve(yes)
      },
    }
    show(question)
  })
}

/** Answers an open question with false (a test's end, a sign-out). */
export function dropQuestion() {
  open?.answer(false)
}

/** The question on screen now, for the dialog's host. */
export function useOpenQuestion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
}
