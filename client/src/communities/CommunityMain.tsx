// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react'
import { SearchBox } from '../search/SearchBox'
import { Icon } from '../ui/Icon'
import { channelPlace } from './channelName'
import { useCommunity } from './communityContext'
import { OwnershipSection } from './OwnershipSection'
import { channelApi } from '../keys/sealedMessages'
import { TextChannel } from './TextChannel'
import { useTimeoutNote } from './timeouts'

/**
 * The middle of a community (ADR 0016): what members should know about its
 * ownership, then the open channel's messages: a text channel, or a voice
 * channel's chat (ADR 0037).
 */
export function CommunityMain({
  menuButton,
  onToggleMembers,
  focusId,
}: {
  /** Narrow windows: opens the channel column. */
  menuButton: ReactNode
  onToggleMembers: () => void
  /** A message to open (a search result, ADR 0025). */
  focusId?: string | null
}) {
  const view = useCommunity()
  const channel = view.channels.find((c) => c.id === view.openChannelId)
  // Timed out (ADR 0034): reading only until it ends.
  const timedOut = useTimeoutNote(view.members.find((m) => m.user_id === view.currentUserId))

  return (
    <>
      <OwnershipSection
        part="notices"
        community={view.community}
        myRole={view.myRole}
        currentUserId={view.currentUserId}
        members={view.members}
        refreshKey={view.ownershipKey}
        onBecameOwner={view.reload}
      />
      {channel ? (
        <TextChannel
          key={channel.id}
          channel={channel}
          api={channelApi(view.community.id, channel.id)}
          title={channel.name}
          // A voice channel's chat (ADR 0037): its speaker, not a hash.
          composerName={channelPlace(channel.name, channel.kind)}
          icon={<Icon name={channel.kind === 'text' ? 'hash' : 'speaker'} />}
          headerStart={menuButton}
          headerEnd={
            <>
              <button
                type="button"
                className="icon-button"
                aria-label="Show or hide members"
                title="Members"
                onClick={onToggleMembers}
              >
                <Icon name="people" />
              </button>
              <SearchBox
                scope={{ kind: 'community', id: view.community.id }}
                label={`Search ${view.community.name}`}
              />
            </>
          }
          focusId={focusId}
          currentUserId={view.currentUserId}
          canDeleteAny={view.canModerate}
          live={view.live}
          onUnreadChange={view.reportUnread}
          people={view.people}
          canPin={view.canModerate}
          onTyping={() => view.live.typing(channel.id)}
          canMentionEveryone={view.canModerate}
          closed={timedOut}
        />
      ) : (
        <>
          <header className="main-header">{menuButton}</header>
          <p className="empty">This community has no text channels yet.</p>
        </>
      )}
    </>
  )
}
