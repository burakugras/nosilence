// SPDX-License-Identifier: AGPL-3.0-only
import { isRefusal } from './http'

/**
 * Something is made once, however often its button is pressed (ADR 0198). What
 * is made gets a number, which stays with it until the server answered: a
 * second press, or one after an answer that was lost, asks with the same
 * number, and the server answers with what it made the first time.
 */
const waiting = new Map<string, { number: string; at: number }>()
/** Later than this, the same words are another thing. */
const SAME_FOR_MS = 10 * 60_000

/** `what` tells one thing from another: where it goes and all that was chosen. */
export async function makeOnce<T>(
  what: unknown[],
  make: (client_id: string) => Promise<T>,
): Promise<T> {
  const now = Date.now()
  for (const [key, { at }] of waiting) if (now - at > SAME_FOR_MS) waiting.delete(key)
  const key = JSON.stringify(what)
  const { number } = waiting.get(key) ?? { number: crypto.randomUUID() }
  waiting.set(key, { number, at: now })
  try {
    const made = await make(number)
    waiting.delete(key)
    return made
  } catch (e) {
    // It said no: nothing was made. Without an answer, it may have been.
    if (isRefusal(e)) waiting.delete(key)
    throw e
  }
}
