// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

export type PlaceChannel = {
  id: string
  name: string
  kind: 'text' | 'voice'
  community_id: string
  unread: number
  mentions: number
}

export type Places = {
  communities: { id: string; name: string; color?: string | null }[]
  channels: PlaceChannel[]
}

/** Every channel in the user's communities, with unread counts (ADR 0051). */
export const listPlaces = () => request<Places>('/api/places')
