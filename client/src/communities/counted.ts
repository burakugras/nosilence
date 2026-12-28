// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A message counts once (ADR 0175), though the app hears of it twice: in a
 * count from the server and as a live event, in either order. Messages are
 * numbered as they are written (`seq`), and a count says how far it goes.
 */

/** Whether a count that goes `to` lacks the message `seq`. */
export const isNewer = (seq: number | undefined, to: number | null | undefined) =>
  seq === undefined || seq > (to ?? 0)

type Counts = Record<string, number>
type Loaded = {
  id: string
  unread?: number
  unread_to?: number | null
  mentions?: number
  mentions_to?: number | null
}
type Arrival = { channel: string; seq: number; unread: boolean; mention: boolean }

/** Counts of one community's channels: loaded ones and live messages as one. */
export function channelCounts() {
  let to = new Map<string, Loaded>()
  // Live messages while a load is on its way: its answer may be from before
  // them, and is not to take them off again.
  let loads = 0
  let arrivals: Arrival[] = []

  /** What a live message adds that the counts do not have yet. */
  const adds = (a: Arrival) => ({
    unread: a.unread && isNewer(a.seq, to.get(a.channel)?.unread_to),
    mention: a.mention && isNewer(a.seq, to.get(a.channel)?.mentions_to),
  })

  return {
    /** A load begins. `answered` gives the counts to show; `done` ends it. */
    load() {
      loads++
      const from = arrivals.length
      return {
        answered(channels: Loaded[]) {
          to = new Map(channels.map((c) => [c.id, c]))
          const unread: Counts = Object.fromEntries(channels.map((c) => [c.id, c.unread ?? 0]))
          const mentions: Counts = Object.fromEntries(channels.map((c) => [c.id, c.mentions ?? 0]))
          for (const a of arrivals.slice(from)) {
            const add = adds(a)
            if (add.unread) unread[a.channel] = (unread[a.channel] ?? 0) + 1
            if (add.mention) mentions[a.channel] = (mentions[a.channel] ?? 0) + 1
          }
          return { unread, mentions }
        },
        done() {
          if (--loads === 0) arrivals = []
        },
      }
    },
    /** A live message in a channel that is not open. */
    arrived(a: Arrival) {
      if (loads > 0) arrivals.push(a)
      return adds(a)
    },
    /** The channel was opened: what arrived in it is read. */
    opened(channel: string) {
      arrivals = arrivals.map((a) =>
        a.channel === channel ? { ...a, unread: false, mention: false } : a,
      )
    },
  }
}
