// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** A community's scheduled event (ADR 0045), as the server sends it. */
export type CommunityEvent = {
  id: string
  title: string
  description: string | null
  /** One of the community's voice channels, or a place written out. */
  channel_id: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
  /** When it ends: its end, or three hours after it started. */
  end_at: string
  status: 'scheduled' | 'live'
  creator: { id: string; display_name: string } | null
  /** Members interested, in the order they said so. */
  interested: string[]
}

export type EventFields = {
  title: string
  description: string | null
  channel_id: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
}

export const listEvents = async (communityId: string) =>
  (await request<{ events: CommunityEvent[] }>(`/api/communities/${communityId}/events`)).events

/** An event on the home page (ADR 0047), with its community's and channel's names. */
export type UpcomingEvent = CommunityEvent & {
  community_id: string
  community_name: string
  channel_name: string | null
}

/** Live and this week's events across the user's communities, and later ones they want. */
export const listUpcomingEvents = async () =>
  (await request<{ events: UpcomingEvent[] }>('/api/events/upcoming')).events

export const createEvent = async (communityId: string, fields: EventFields) =>
  (
    await request<{ event: CommunityEvent }>(`/api/communities/${communityId}/events`, {
      method: 'POST',
      body: fields,
    })
  ).event

export const updateEvent = async (id: string, fields: Partial<EventFields>) =>
  (await request<{ event: CommunityEvent }>(`/api/events/${id}`, { method: 'PATCH', body: fields }))
    .event

export const deleteEvent = (id: string) => request<void>(`/api/events/${id}`, { method: 'DELETE' })
export const startEvent = (id: string) =>
  request<void>(`/api/events/${id}/start`, { method: 'POST' })
export const endEvent = (id: string) => request<void>(`/api/events/${id}/end`, { method: 'POST' })

export const setInterest = (id: string, interested: boolean) =>
  request<void>(`/api/events/${id}/interest`, { method: 'PUT', body: { interested } })

/** Told to those interested when an event starts (the user's topic). */
export type EventStartedNotice = {
  event_id: string
  community_id: string
  community_name: string
  title: string
  channel_id: string | null
}
