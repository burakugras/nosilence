// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The top of a channel's history (ADR 0074): what the channel is, that its
 * messages are end-to-end encrypted, and for moderators a way to invite
 * people. Shown once there is nothing older to load.
 */
import type { CSSProperties } from 'react'
import type { Channel } from '../api/communities'
import { openCommunitySettings } from '../settings/settingsDialog'
import { markColors } from '../ui/colors'
import { Icon } from '../ui/Icon'
import { useCommunity } from './communityContext'

export function ChannelStart({ channel }: { channel: Channel }) {
  const { community, canModerate } = useCommunity()
  const [a, b] = markColors(community.id, community.color)
  const voice = channel.kind === 'voice'
  return (
    // Under a room's table (ADR 0071) the chat has little room: a small start.
    <div className={voice ? 'conversation-start compact' : 'conversation-start'}>
      <span
        className="start-mark"
        style={{ '--start-a': a, '--start-b': b } as CSSProperties}
        aria-hidden="true"
      >
        <Icon name={voice ? 'speaker' : 'hash'} />
      </span>
      <h2>{voice ? `${channel.name}'s chat` : `Welcome to #${channel.name}`}</h2>
      <p>
        {voice
          ? `Write here while you talk, or when nobody is in the room.`
          : `This is the start of #${channel.name} in ${community.name}.`}
      </p>
      <p className="start-note">
        <Icon name="lock" /> Messages here are end-to-end encrypted.
      </p>
      {canModerate && !voice && (
        <button
          type="button"
          className="secondary"
          onClick={() => openCommunitySettings(community.id, 'invites')}
        >
          <Icon name="invite" /> Invite people
        </button>
      )}
    </div>
  )
}
