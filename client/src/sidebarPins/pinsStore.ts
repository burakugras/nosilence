// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The channels and conversations pinned to the top of the sidebar (ADR 0161),
 * kept with the account so every device shows the same. Conversations take
 * their name and counts from the list of conversations; a channel's counts
 * come with the list, then grow with new messages (`notify`). The community
 * on screen counts its own channels, and those counts are used while it is.
 */
import { useMemo, useSyncExternalStore } from 'react'
import {
  addSidebarPin,
  listSidebarPins,
  orderSidebarPins,
  removeSidebarPin,
  type PinTarget,
  type SidebarPin,
} from '../api/sidebarPins'
import { openChannelId, type ChannelRead } from '../communities/communityList'
import { isNewer } from '../communities/counted'
import type { MessageNotice } from '../gateway/types'
import { onUserEvent } from '../gateway/userLive'

type Counts = Record<string, number>

let pins: SidebarPin[] = []
/** As the server last had them: what a change it did not take goes back to (ADR 0216). */
let held: SidebarPin[] = []
let shown: { community: string; unread: Counts; mentions: Counts } | undefined
let version = 0
const listeners = new Set<() => void>()

function drawn() {
  version++
  listeners.forEach((l) => l())
}
function set(next: SidebarPin[]) {
  pins = next
  drawn()
}

/** The pins with the counts of the community on screen in place of older ones. */
function counted(): SidebarPin[] {
  return pins.map((p) =>
    p.type === 'channel' && shown?.community === p.community_id
      ? {
          ...p,
          unread: Math.min(100, shown.unread[p.id] ?? p.unread),
          mentions: Math.min(100, shown.mentions[p.id] ?? p.mentions),
        }
      : p,
  )
}

// Only the newest load counts, and one that a new message or a change made
// here overtook is asked for again: it may be from before it.
let newest = 0
let changes = 0
let writing = 0

export async function reloadPins(again = false): Promise<void> {
  // The list is loaded once the changes on their way have arrived.
  if (writing > 0) return
  const mine = ++newest
  const before = changes
  let next: SidebarPin[]
  try {
    next = await listSidebarPins()
  } catch {
    // Offline for a moment: keep what we have.
    return
  }
  if (mine !== newest || writing > 0) return
  if (changes !== before && !again) return reloadPins(true)
  held = next
  set(next)
}

/**
 * A change shown at once, saved, and then the list as the server has it. One
 * is saved after the other: two quick moves cannot arrive the wrong way round.
 */
let saving: Promise<unknown> = Promise.resolve()
async function write(next: SidebarPin[], save: () => Promise<unknown>) {
  changes++
  set(next)
  writing++
  try {
    const mine = saving.then(save)
    saving = mine.catch(() => undefined)
    await mine
    held = next
  } catch (e) {
    // The reload below may not come either. A later change stays on the screen.
    if (writing === 1) set(held)
    throw e
  } finally {
    writing--
    await reloadPins()
  }
}

export const isPinned = (type: PinTarget, id: string) =>
  pins.some((p) => p.type === type && p.id === id)

/** Pins a place, below the others. Rejects when it could not be. */
export const pinPlace = (type: PinTarget, id: string) =>
  // What a channel's row shows comes with the list.
  write(pins, () => addSidebarPin(type, id))

export const unpinPlace = (type: PinTarget, id: string) =>
  write(
    pins.filter((p) => !(p.type === type && p.id === id)),
    () => removeSidebarPin(type, id),
  )

/** Moves a pinned place to where `target` is, the others making room. */
export function movePin(id: string, target: string) {
  const from = pins.findIndex((p) => p.id === id)
  const to = pins.findIndex((p) => p.id === target)
  if (from < 0 || to < 0 || from === to) return Promise.resolve()
  const next = pins.filter((p) => p.id !== id)
  next.splice(to, 0, pins[from])
  return write(next, () => orderSidebarPins(next.map((p) => p.id)))
}

/** The counts of the community on screen, as its view knows them. */
export function showCounts(community: string, unread: Counts, mentions: Counts) {
  shown = { community, unread, mentions }
  if (pins.some((p) => p.type === 'channel' && p.community_id === community)) drawn()
}

/** The community left the screen: its counts are kept, and grow from there. */
export function keepCounts(community: string) {
  if (shown?.community !== community) return
  const last = counted()
  changes++
  shown = undefined
  set(last)
}

function onNotice(notice: MessageNotice) {
  if (notice.community_id === shown?.community || notice.channel_id === openChannelId()) return
  if (!isPinned('channel', notice.channel_id)) return
  changes++
  set(
    pins.map((p) =>
      p.type === 'channel' && p.id === notice.channel_id
        ? {
            ...p,
            // A thread's replies are not the channel's unread (ADR 0040).
            unread: Math.min(
              100,
              p.unread + (!notice.thread_id && isNewer(notice.seq, p.unread_to) ? 1 : 0),
            ),
            mentions: Math.min(
              100,
              p.mentions + (notice.mentioned && isNewer(notice.seq, p.mentions_to) ? 1 : 0),
            ),
          }
        : p,
    ),
  )
}

const CHANGES = ['places_changed', 'community_renamed', 'community_left', 'person_changed']
let timer: ReturnType<typeof setTimeout> | undefined
const unreadOf = (p: SidebarPin) => (p.type === 'channel' ? p.unread + p.mentions : 0)

/** While signed in: load now and whenever the list changes. Returns a stop function. */
export function followPins(): () => void {
  void reloadPins()
  const stop = onUserEvent((event, payload) => {
    if (event === 'joined' || event === 'sidebar_pins_changed') void reloadPins()
    // Names, places gone, and messages that count no more (ADR 0215).
    if (
      (pins.length > 0 && CHANGES.includes(event)) ||
      (event === 'messages_gone' && counted().some((p) => unreadOf(p) > 0))
    ) {
      clearTimeout(timer)
      timer = setTimeout(() => void reloadPins(), 300)
    }
    // Read on another device (ADR 0195).
    if (event === 'channel_read') {
      const { channel_id } = payload as ChannelRead
      if (
        counted().some(
          (p) => p.type === 'channel' && p.id === channel_id && p.unread + p.mentions > 0,
        )
      )
        void reloadPins()
    }
    if (event === 'notify') onNotice(payload as MessageNotice)
  })
  return () => {
    stop()
    clearTimeout(timer)
    // One still on its way was for who signed out.
    newest++
    shown = undefined
    held = []
    set([])
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function usePins(): SidebarPin[] {
  const now = useSyncExternalStore(subscribe, () => version)
  // The version stands for the list and the counts, both kept outside React.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(counted, [now])
}
