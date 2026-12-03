// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import type { Channel } from '../../api/communities'
import { Icon } from '../../ui/Icon'
import { useCommunity } from '../communityContext'
import { EventsDialog } from './EventsDialog'
import { useCommunityEvents } from './eventsStore'

/**
 * The top of a community's channel column (ADR 0045): what is happening now,
 * with Join for a voice channel, and "Events" with how many are planned,
 * which opens them.
 */
export function EventsEntry({ onJoin }: { onJoin: (channel: Channel) => void }) {
  const { community, channels, members, live, currentUserId, canModerate } = useCommunity()
  const { events, reload } = useCommunityEvents(community.id, live)
  const [open, setOpen] = useState(false)
  const now = events.filter((e) => e.status === 'live')

  return (
    <div className="events-entry">
      {now.map((e) => {
        const channel = channels.find((c) => c.id === e.channel_id)
        return (
          <div key={e.id} className="event-live" role="status">
            <span className="event-dot" aria-hidden="true" />
            <button
              type="button"
              className="event-live-title"
              title={e.title}
              onClick={() => setOpen(true)}
            >
              <span className="event-live-label">Now</span>
              <span className="event-live-name">{e.title}</span>
            </button>
            {channel && (
              <button
                type="button"
                className="event-live-join"
                aria-label={`Join ${e.title} in ${channel.name}`}
                onClick={() => onJoin(channel)}
              >
                Join
              </button>
            )}
          </div>
        )
      })}
      <button
        type="button"
        className="side-item events-row"
        aria-haspopup="dialog"
        aria-label={events.length ? `Events, ${events.length} planned` : 'Events'}
        onClick={() => setOpen(true)}
      >
        <Icon name="calendar" />
        <span className="name">Events</span>
        {events.length > 0 && (
          <span className="events-count" aria-hidden="true">
            {events.length}
          </span>
        )}
      </button>
      {open && (
        <EventsDialog
          communityId={community.id}
          events={events}
          channels={channels}
          members={members}
          currentUserId={currentUserId}
          canManage={canModerate}
          onJoin={onJoin}
          onChanged={reload}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
