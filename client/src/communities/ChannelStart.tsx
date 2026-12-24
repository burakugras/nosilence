// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * The top of a channel's history (ADR 0074): what the channel is, that its
 * messages are end-to-end encrypted, and for moderators a way to invite
 * people. Shown once there is nothing older to load.
 */
import type { CSSProperties } from 'react'
import type { Channel } from '../api/communities'
import { openInvite } from '../settings/settingsDialog'
import { markColors } from '../ui/colors'
import { Icon } from '../ui/Icon'
import { channelIcon } from './channelIcon'
import { useCommunity } from './communityContext'

export function ChannelStart({ channel }: { channel: Channel }) {
  const { t } = useTranslation()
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
        <Icon name={channelIcon(channel)} />
      </span>
      <h2>
        {voice
          ? t('communities.sChat', { name: channel.name })
          : t('communities.welcomeTo', { name: channel.name })}
      </h2>
      <p>
        {voice
          ? t('communities.writeHereWhileYouTalk')
          : t('communities.thisIsTheStartOf', { name: channel.name, name2: community.name })}
      </p>
      {channel.announcement && <p>{t('communities.announcementsComeHere')}</p>}
      <p className="start-note">
        <Icon name="lock" /> {t('communities.messagesHereAreEndTo')}
      </p>
      {canModerate && !voice && (
        <button type="button" className="secondary" onClick={() => openInvite(community.id)}>
          <Icon name="invite" /> {t('communities.invitePeople')}
        </button>
      )}
    </div>
  )
}
