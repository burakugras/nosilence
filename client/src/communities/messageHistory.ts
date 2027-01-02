// SPDX-License-Identifier: AGPL-3.0-only
import { noVotes } from './polls'
import type { Message, MessagePage } from '../api/messages'

/**
 * The messages shown, oldest first. `hasMore`: older ones remain;
 * `hasNewer`: an older part of the history is shown (a jump to an old
 * message), and newer ones remain up to the present.
 */
export type History = { messages: Message[]; hasMore: boolean; hasNewer?: boolean }

// The server's sequence number decides; time and id only for messages without one.
/**
 * At most this many messages are kept loaded (ADR 0061): going further back
 * or forward lets the far end go, and it loads again when the reader returns.
 * The page stays light however long someone reads.
 */
export const MAX_LOADED = 300
/** At the present, live messages may go this far past `MAX_LOADED` before the oldest go. */
export const LIVE_SLACK = 50

/** An older page added; past `MAX_LOADED` the newest go, to be loaded again. */
export function withOlder(current: History | undefined, page: MessagePage): History {
  const messages = merge(current?.messages ?? [], page.messages)
  if (messages.length > MAX_LOADED)
    return { messages: messages.slice(0, MAX_LOADED), hasMore: page.has_more, hasNewer: true }
  return { messages, hasMore: page.has_more, hasNewer: current?.hasNewer }
}

/** A newer page added; past `MAX_LOADED` the oldest go, to be loaded again. */
export function withNewer(current: History | undefined, page: MessagePage): History {
  const messages = merge(current?.messages ?? [], page.messages)
  const hasNewer = !!page.has_newer
  if (messages.length > MAX_LOADED)
    return { messages: messages.slice(-MAX_LOADED), hasMore: true, hasNewer }
  return { messages, hasMore: current?.hasMore ?? true, hasNewer }
}

/**
 * Live messages at the present: once there are `LIVE_SLACK` more than
 * `MAX_LOADED`, the oldest go, but never one at or after `firstInSight` (the
 * index of the first message on screen). Null when none can go.
 */
export function withoutOldest(current: History, firstInSight: number): History | null {
  const count = current.messages.length
  if (count <= MAX_LOADED + LIVE_SLACK) return null
  const drop = Math.min(count - MAX_LOADED, firstInSight)
  if (drop <= 0) return null
  return { ...current, messages: current.messages.slice(drop), hasMore: true }
}

/**
 * Live messages piling up under a reader who stays where they are, or went away
 * (ADR 0202): the newest go, as when an older part is shown, and "Jump to
 * present" brings them. Null while there is room.
 */
export function withoutNewest(current: History): History | null {
  if (current.messages.length <= MAX_LOADED + LIVE_SLACK) return null
  return { ...current, messages: current.messages.slice(0, MAX_LOADED), hasNewer: true }
}

/**
 * The part of the history from `first` to `last` (their `seq`) as the server
 * has it now, or undefined when it is too long to ask for.
 */
export async function reread(
  page: (after: string) => Promise<MessagePage>,
  first: number,
  last: number,
): Promise<Message[] | undefined> {
  const found: Message[] = []
  let after = first - 1
  for (let i = 0; i < 10; i++) {
    const p = await page(String(after))
    const on = p.messages.filter((m) => m.seq > after)
    found.push(...on.filter((m) => m.seq <= last))
    if (!p.has_newer || on.length === 0 || on[on.length - 1].seq >= last) return found
    after = on[on.length - 1].seq
  }
}

/**
 * The messages from `first` to `last` as just read again: changed ones change,
 * and those deleted while nobody told us go (ADR 0214).
 */
export function withReread(current: History, found: Message[], first: number, last: number) {
  const now = new Map(found.map((m) => [m.id, m]))
  return {
    ...current,
    messages: current.messages.flatMap((m) => {
      if (m.seq < first || m.seq > last) return [m]
      const fresh = now.get(m.id)
      return fresh ? [withReactions(fresh, m)] : []
    }),
  }
}

const byTime = (a: Message, b: Message) =>
  (a.seq ?? 0) - (b.seq ?? 0) ||
  a.inserted_at.localeCompare(b.inserted_at) ||
  a.id.localeCompare(b.id)

/**
 * Adds messages that are not there yet and keeps the list in time order. Live
 * events carry no reactions (ADR 0017): the ones already shown are kept.
 */
export function merge(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]))
  for (const m of incoming) byId.set(m.id, withReactions(m, byId.get(m.id)))
  return [...byId.values()].sort(byTime)
}

/** `next` with the reactions and poll votes of `previous` when it carries none (live events). */
export const withReactions = (next: Message, previous?: Message): Message => ({
  ...next,
  reactions: next.reactions ?? previous?.reactions ?? [],
  // A new poll (in a live event) has no votes yet.
  ...(next.poll
    ? { poll_votes: next.poll_votes ?? previous?.poll_votes ?? noVotes(next.poll) }
    : {}),
})

/**
 * Combines what we have with a freshly loaded latest page (after a reconnect).
 * The page is the truth for the time it covers, so messages deleted while we
 * were offline disappear. If the page does not reach back to what we have,
 * there is a gap: start again from the page.
 */
export function reconcile(current: History | undefined, page: MessagePage): History {
  const fresh = { messages: page.messages, hasMore: page.has_more }
  if (!current || page.messages.length === 0) return fresh
  const ids = new Set(page.messages.map((m) => m.id))
  const overlaps = !page.has_more || current.messages.some((m) => ids.has(m.id))
  if (!overlaps) return fresh
  const oldest = page.messages[0]
  const older = current.messages.filter((m) => byTime(m, oldest) < 0)
  return { messages: merge(older, page.messages), hasMore: current.hasMore }
}
