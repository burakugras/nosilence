// SPDX-License-Identifier: AGPL-3.0-only
import type { ChannelKind } from './communities'
import { request } from './http'

/** A place pinned to the top of the sidebar (ADR 0161). */
export type PinnedChannel = {
  type: 'channel'
  id: string
  community_id: string
  name: string
  kind: ChannelKind
  announcement: boolean
  unread: number
  mentions: number
  /** How far each count goes: its newest message's `seq` (ADR 0175). */
  unread_to?: number | null
  mentions_to?: number | null
}
export type SidebarPin = PinnedChannel | { type: 'conversation'; id: string }
export type PinTarget = SidebarPin['type']

export const listSidebarPins = async () =>
  (await request<{ pins: SidebarPin[] }>('/api/sidebar-pins')).pins

export const addSidebarPin = (type: PinTarget, id: string) =>
  request<void>(`/api/sidebar-pins/${type}/${id}`, { method: 'PUT' })

export const removeSidebarPin = (type: PinTarget, id: string) =>
  request<void>(`/api/sidebar-pins/${type}/${id}`, { method: 'DELETE' })

/** The whole list's order, by the ids of the channels and conversations. */
export const orderSidebarPins = (ids: string[]) =>
  request<void>('/api/sidebar-pins', { method: 'PUT', body: { ids } })
