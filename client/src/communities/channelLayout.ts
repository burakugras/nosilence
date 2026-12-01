// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The channel list's shape (ADR 0036): channels without a category first,
 * then each category with its channels, in the server's order. Moving things
 * gives a whole new layout to save.
 */
import { useSyncExternalStore } from 'react'
import type { Category, Channel, Layout } from '../api/communities'

export type Group = { category: Category | null; channels: Channel[] }

/** Channels without a category, then every category (empty ones too). */
export function groups(categories: Category[], channels: Channel[]): Group[] {
  const known = new Set(categories.map((c) => c.id))
  const loose = channels.filter((c) => !c.category_id || !known.has(c.category_id))
  return [
    { category: null, channels: loose },
    ...categories.map((category) => ({
      category,
      channels: channels.filter((c) => c.category_id === category.id),
    })),
  ]
}

/** The layout to save for these groups. */
export function layoutOf(list: Group[]): Layout {
  return {
    categories: list.flatMap((g) => (g.category ? [g.category.id] : [])),
    channels: list.flatMap((g) =>
      g.channels.map((c) => ({ id: c.id, category_id: g.category?.id ?? null })),
    ),
  }
}

/**
 * Moves a channel into `categoryId` (null: no category) before the channel
 * `beforeId`, or to the end of it. The new groups, or null if nothing moved.
 */
export function moveChannel(
  list: Group[],
  channelId: string,
  categoryId: string | null,
  beforeId?: string | null,
): Group[] | null {
  const channel = list.flatMap((g) => g.channels).find((c) => c.id === channelId)
  if (!channel || beforeId === channelId) return null
  const without = list.map((g) => ({
    ...g,
    channels: g.channels.filter((c) => c.id !== channelId),
  }))
  const target = without.find((g) => (g.category?.id ?? null) === categoryId)
  if (!target) return null
  const at = beforeId ? target.channels.findIndex((c) => c.id === beforeId) : -1
  target.channels.splice(at < 0 ? target.channels.length : at, 0, {
    ...channel,
    category_id: categoryId,
  })
  return same(list, without) ? null : without
}

/** Moves a category before `beforeId`, or to the end. */
export function moveCategory(
  list: Group[],
  categoryId: string,
  beforeId?: string | null,
): Group[] | null {
  const moving = list.find((g) => g.category?.id === categoryId)
  if (!moving || beforeId === categoryId) return null
  const [loose, ...cats] = list
  const rest = cats.filter((g) => g !== moving)
  const at = beforeId ? rest.findIndex((g) => g.category?.id === beforeId) : -1
  rest.splice(at < 0 ? rest.length : at, 0, moving)
  const next = [loose, ...rest]
  return same(list, next) ? null : next
}

const same = (a: Group[], b: Group[]) => JSON.stringify(layoutOf(a)) === JSON.stringify(layoutOf(b))

// --- Collapsed categories: each person's own, on this device. ---

const KEY = 'nosilence.collapsedCategories'
const listeners = new Set<() => void>()
let collapsed: Set<string> = read()

function read(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

/** Collapses or opens a category (by id, unique across communities). */
export function toggleCategory(id: string) {
  const next = new Set(collapsed)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsed = next
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]))
  } catch {
    // Private window or storage off: it holds until the app closes.
  }
  listeners.forEach((l) => l())
}

export const useCollapsedCategories = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => collapsed,
  )
