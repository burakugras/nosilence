// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ConversationSummary } from '../api/conversations'
import { useDraftPlaces } from '../communities/drafts'
import { Link } from '../components/Link'
import { levelIcon, levelNote, settingOf, useLevels } from '../notifications/levels'
import { NotificationMenu } from '../notifications/NotificationMenu'
import { useFriendsPresence } from '../presence/friendsPresence'
import { conversationTitle } from '../social/conversationsStore'
import { typingText, useTyping } from '../typing/typingStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { useConversationCalls } from '../voice/conversationCalls'
import { DraftMark, RowName } from './RowName'

/**
 * A conversation in the sidebar: in Home's list, and among the pinned places
 * (ADR 0161). A right click opens its notifications and pinning, which its
 * page also has.
 */
export function ConversationRow({
  conversation: c,
  path,
  currentUserId,
  ...rest
}: {
  conversation: ConversationSummary
  path: string
  currentUserId: string
} & Pick<React.HTMLAttributes<HTMLAnchorElement>, 'aria-keyshortcuts'>) {
  const { t } = useTranslation()
  const presence = useFriendsPresence()
  const calls = useConversationCalls()
  useLevels()
  const drafts = useDraftPlaces()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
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
    (level ? `${named}, ${levelNote(level)}` : named) + (drafted ? t('layout.draftLabel') : '')
  return (
    <>
      <Link
        {...rest}
        to={`/messages/${c.id}`}
        className={['side-item', unread > 0 && 'unread', muted && 'muted']
          .filter(Boolean)
          .join(' ')}
        aria-current={open ? 'page' : undefined}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu(e.currentTarget)
        }}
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
      {/* On the page itself: the list's faded edge would fade it too. */}
      {menu &&
        createPortal(
          <NotificationMenu
            type="conversation"
            id={c.id}
            name={title}
            anchor={menu}
            onClose={() => setMenu(null)}
          />,
          document.body,
        )}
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
