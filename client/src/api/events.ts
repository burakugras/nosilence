// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import { makeOnce } from './makeOnce'

/** How an event repeats (ADR 0066); monthly is the same weekday of the month. */
export type Repeat = 'daily' | 'weekly' | 'biweekly' | 'monthly'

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
  /** A repeating event (ADR 0066): `starts_at` is its next time. */
  repeat?: Repeat | null
  /** The time zone whose clock the repeat follows ("Europe/Istanbul"). */
  time_zone?: string | null
  /** Its last day (a date in that zone), or none. */
  repeat_until?: string | null
  /** The first time of the series, which the rule follows. */
  series_start?: string | null
}

export type EventFields = {
  title: string
  description: string | null
  channel_id: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
  repeat: Repeat | null
  time_zone: string | null
  repeat_until: string | null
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
    await makeOnce(['event', communityId, fields], (client_id) =>
      request<{ event: CommunityEvent }>(`/api/communities/${communityId}/events`, {
        method: 'POST',
        body: { ...fields, client_id },
        once: true,
      }),
    )
  ).event

export const updateEvent = async (id: string, fields: Partial<EventFields>) =>
  (await request<{ event: CommunityEvent }>(`/api/events/${id}`, { method: 'PATCH', body: fields }))
    .event

export const deleteEvent = (id: string) => request<void>(`/api/events/${id}`, { method: 'DELETE' })
/**
 * What is done to one time of an event says which (`starts_at` as shown): if
 * someone else did it a moment ago, the next time is left alone (ADR 0204).
 */
const onTime = (what: 'start' | 'end' | 'skip') => (id: string, starts_at: string) =>
  request<void>(`/api/events/${id}/${what}`, { method: 'POST', body: { starts_at } })
export const startEvent = onTime('start')
export const endEvent = onTime('end')
/** A repeating event's next time is skipped: it moves to the one after (ADR 0066). */
export const skipEvent = onTime('skip')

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
