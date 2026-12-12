// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { typingText, useTyping } from '../typing/typingStore'
import { useFriendsPresence } from '../presence/friendsPresence'
import { Link } from '../components/Link'
import { conversationTitle, useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { SwitcherButton } from '../switcher/SwitcherButton'

/** Home's channel column: friends and direct messages (ADR 0016). */
export function HomeSidebar({ path, currentUserId }: { path: string; currentUserId: string }) {
  const presence = useFriendsPresence()
  const conversations = useConversations()
  const requests = useFriendRequests()
  return (
    <>
      <div className="side-header switcher-header">
        <SwitcherButton />
      </div>
      <nav className="side-list" aria-label="Home">
        <Link to="/" className="side-item" aria-current={path === '/' ? 'page' : undefined}>
          <Icon name="home" />
          <span className="name">Catch up</span>
        </Link>
        <Link
          to="/friends"
          className={requests > 0 ? 'side-item unread' : 'side-item'}
          aria-current={path === '/friends' ? 'page' : undefined}
          aria-label={
            requests > 0
              ? `Friends, ${requests} friend ${requests === 1 ? 'request' : 'requests'}`
              : undefined
          }
        >
          <Icon name="people" />
          <span className="name">Friends</span>
          {requests > 0 && (
            <span className="unread-count" aria-hidden="true">
              {requests > 99 ? '99+' : requests}
            </span>
          )}
        </Link>
        <p className="section-title">
          Direct messages
          <Link to="/messages" className="link-button" aria-label="New group" title="New group">
            <Icon name="plus" />
          </Link>
        </p>
        {conversations === undefined ? (
          <Skeleton
            kind="people"
            rows={4}
            className="side-skeleton"
            label="Loading conversations…"
          />
        ) : conversations.length === 0 ? (
          <EmptyState className="small side-empty">
            <p className="muted">
              No conversations yet. Message a friend or someone in your communities.
            </p>
          </EmptyState>
        ) : (
          conversations.map((c) => {
            const title = conversationTitle(c, currentUserId)
            const other = c.members.find((m) => m.id !== currentUserId)
            return (
              <Link
                key={c.id}
                to={`/messages/${c.id}`}
                className={c.unread > 0 ? 'side-item unread' : 'side-item'}
                aria-current={path === `/messages/${c.id}` ? 'page' : undefined}
                aria-label={c.unread > 0 ? `${title}, ${c.unread} unread` : title}
              >
                {c.kind === 'group' || !other ? (
                  <Avatar id={c.id} name={String(c.members.length)} size="small" />
                ) : (
                  <Avatar
                    id={other.id}
                    name={other.display_name}
                    size="small"
                    avatar={other.avatar}
                    // Only friends' status is known here; no dot rather than a wrong one.
                    status={presence.get(other.id)?.status}
                  />
                )}
                <span className="name">{title}</span>
                <TypingDots id={c.id} me={currentUserId} />
                {c.unread > 0 && (
                  <span className="unread-count" aria-hidden="true">
                    {c.unread > 99 ? '99+' : c.unread}
                  </span>
                )}
              </Link>
            )
          })
        )}
      </nav>
    </>
  )
}

/** Three moving dots while someone else is typing in the conversation (ADR 0022). */
function TypingDots({ id, me }: { id: string; me: string }) {
  const typers = useTyping(id).filter((p) => p.id !== me)
  if (typers.length === 0) return null
  return (
    <span
      className="typing-dots"
      role="img"
      aria-label={typingText(typers.map((p) => p.name)) ?? ''}
    >
      <i />
      <i />
      <i />
    </span>
  )
}
