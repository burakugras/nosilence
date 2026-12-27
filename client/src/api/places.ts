// SPDX-License-Identifier: AGPL-3.0-only
import { inReadersLanguage } from '../communities/channelName'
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
  communities: { id: string; name: string; color?: string | null; picture?: number | null }[]
  channels: PlaceChannel[]
}

/** Every channel in the user's communities, with unread counts (ADR 0051); starting names in the reader's language (ADR 0096). */
export const listPlaces = async () => {
  const places = await request<Places>('/api/places')
  return { ...places, channels: inReadersLanguage(places.channels) }
}
