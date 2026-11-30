// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react'
import { SearchBox } from '../search/SearchBox'
import { Icon } from '../ui/Icon'
import { useCommunity } from './communityContext'
import { OwnershipSection } from './OwnershipSection'
import { channelApi } from '../keys/channelMessages'
import { TextChannel } from './TextChannel'

/**
 * The middle of a community (ADR 0016): what members should know about its
 * ownership, then the open text channel.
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
  const channel = view.channels.find((c) => c.id === view.openTextId)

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
          composerName={`#${channel.name}`}
          icon={<Icon name="hash" />}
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
