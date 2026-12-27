// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef } from 'react'
import { useListKeys } from '../ui/listKeys'
import { useScrollEdges } from '../ui/scrollEdges'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { typingText, useTyping } from '../typing/typingStore'
import { useFriendsPresence } from '../presence/friendsPresence'
import { Link } from '../components/Link'
import { conversationTitle, useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { useConversationCalls } from '../voice/conversationCalls'
import { levelIcon, levelNote, settingOf, useLevels } from '../notifications/levels'
import { useDraftPlaces } from '../communities/drafts'
import { DraftMark, RowName } from './RowName'
import { SwitcherButton } from '../switcher/SwitcherButton'

/** Home's channel column: friends and direct messages (ADR 0016). */
export function HomeSidebar({ path, currentUserId }: { path: string; currentUserId: string }) {
  const { t } = useTranslation()
  const presence = useFriendsPresence()
  const calls = useConversationCalls()
  useLevels()
  const conversations = useConversations()
  const drafts = useDraftPlaces()
  const requests = useFriendRequests()
  const sideList = useRef<HTMLElement>(null)
  useScrollEdges(sideList)
  useListKeys(sideList)
  return (
    <>
      <div className="side-header switcher-header">
        <SwitcherButton />
      </div>
      <nav ref={sideList} className="side-list" aria-label={t('layout.home')} data-region="side">
        <Link to="/" className="side-item" aria-current={path === '/' ? 'page' : undefined}>
          <Icon name="home" />
          <span className="name">{t('layout.catchUp')}</span>
        </Link>
        <Link
          to="/friends"
          className={requests > 0 ? 'side-item unread' : 'side-item'}
          aria-current={path === '/friends' ? 'page' : undefined}
        >
          <Icon name="people" />
          <RowName
            name={t('layout.friends')}
            label={
              requests > 0 ? t('layout.friendsRequests', { count: requests }) : t('layout.friends')
            }
          />
          {requests > 0 && (
            <span className="unread-count" aria-hidden="true">
              {requests > 99 ? '99+' : requests}
            </span>
          )}
        </Link>
        <p className="section-title">
          {t('layout.directMessages')}
          <Link
            to="/messages"
            className="link-button"
            aria-label={t('layout.newGroup')}
            title={t('layout.newGroup')}
          >
            <Icon name="plus" />
          </Link>
        </p>
        {conversations === undefined ? (
          <Skeleton
            kind="people"
            rows={4}
            className="side-skeleton"
            label={t('layout.loadingConversations')}
          />
        ) : conversations.length === 0 ? (
          <EmptyState className="small side-empty">
            <p className="muted">{t('layout.noConversationsYetMessageA')}</p>
          </EmptyState>
        ) : (
          conversations.map((c) => {
            const title = conversationTitle(c, currentUserId)
            const other = c.members.find((m) => m.id !== currentUserId)
            // A call going on there (ADR 0111): a green handset with its count.
            const inCall = calls.get(c.id)?.people.length ?? 0
            const callText = inCall > 0 ? t('voice.peopleInCall', { count: inCall }) : undefined
            // Its own level in sight (ADR 0115): muted fades, as a channel does.
            const own = settingOf('conversation', c.id)
            const level = own && own.level !== 'all' ? own : undefined
            const muted = level?.level === 'none'
            const unread = muted ? 0 : c.unread
            const named = unread > 0 ? t('layout.unread', { title, unread }) : title
            const open = path === `/messages/${c.id}`
            // Something written there and not sent (ADR 0158).
            const drafted = !open && drafts.has(c.id)
            const label =
              (level ? `${named}, ${levelNote(level)}` : named) +
              (drafted ? t('layout.draftLabel') : '')
            return (
              <Link
                key={c.id}
                to={`/messages/${c.id}`}
                className={['side-item', unread > 0 && 'unread', muted && 'muted']
                  .filter(Boolean)
                  .join(' ')}
                aria-current={open ? 'page' : undefined}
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
                <RowName name={title} label={callText ? `${label}. ${callText}` : label} />
                {drafted && <DraftMark />}
                {level && (
                  <span className="level-mark" title={levelNote(level)} aria-hidden="true">
                    <Icon name={levelIcon(level.level)} />
                  </span>
                )}
                <TypingDots id={c.id} me={currentUserId} />
                {inCall > 0 && (
                  <span className="call-mark" title={callText} aria-hidden="true">
                    <Icon name="phone" />
                    {inCall}
                  </span>
                )}
                {unread > 0 && (
                  <span className="unread-count" aria-hidden="true">
                    {unread > 99 ? '99+' : unread}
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
