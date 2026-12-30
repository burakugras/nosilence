// SPDX-License-Identifier: AGPL-3.0-only
import { useToday } from '../../data/today'
import { useTranslation } from 'react-i18next'
import { memo, type ReactNode } from 'react'
import type { Message } from '../../api/messages'
import { ReminderMark } from '../../reminders/ReminderMark'
import { SavedMark } from '../../saved/SavedMark'
import { Avatar } from '../../ui/Avatar'
import { formatTime } from '../../ui/dates'
import { Icon } from '../../ui/Icon'
import { PinnedMark } from '../PinsPanel'
import { agoText, repliesText } from '../threads'
import { WebhookTag } from '../WebhookPost'
import { when } from '../when'
import { MessageBody } from './MessageBody'
import { MessageTools } from './MessageTools'
import { ReactionButton } from './Reactions'
import { ReplyQuote } from './ReplyQuote'
import type { RowActions, RowProps } from './rowActions'

/** One message in the list; drawn again only when its own props change. */
export const MessageRow = memo(function MessageRow(props: RowProps) {
  const {
    m,
    grouped,
    mentionsMe,
    firstUnseen,
    arrived,
    unseen,
    threadRoot,
    threadOpen,
    saved,
    reminder,
    editing,
    canOpenPerson,
    hasThreads,
    actions,
  } = props
  useToday()
  const { t } = useTranslation()
  const name = m.deleted
    ? t('communities.deletedMessage')
    : (m.webhook?.name ?? m.author?.display_name ?? t('communities.deletedUser'))
  return (
    <li
      data-message-id={m.id}
      data-new={firstUnseen ? t('communities.newMark') : undefined}
      tabIndex={-1}
      className={
        [
          !grouped && 'grouped-start',
          firstUnseen && 'first-unseen',
          arrived && 'arrived',
          unseen && 'unseen',
          mentionsMe && 'mentions-me',
          m.reply_to && 'has-reply',
          m.pinned && 'pinned',
          threadRoot && 'thread-root',
          m.deleted && 'deleted',
          editing && 'editing',
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
    >
      <div className="gutter">
        {grouped && m.pinned && <PinnedMark />}
        {grouped && saved && <SavedMark compact />}
        {grouped && reminder && <ReminderMark at={reminder} compact />}
        {grouped ? (
          <time dateTime={m.inserted_at}>{formatTime(m.inserted_at)}</time>
        ) : (
          <AuthorButton m={m} enabled={canOpenPerson} open={actions.openPerson} picture>
            {m.webhook ? (
              <Avatar
                id={m.webhook.id ?? m.webhook.name}
                name={name}
                size="large"
                avatar={m.webhook.id ? m.webhook.avatar : null}
                of="webhook"
              />
            ) : (
              <Avatar
                id={m.author?.id ?? 'deleted'}
                name={name}
                size="large"
                avatar={m.author?.avatar}
              />
            )}
          </AuthorButton>
        )}
      </div>
      <div className="body">
        {m.reply_to && <ReplyQuote reply={m.reply_to} onJump={actions.jumpTo} />}
        {!grouped && (
          <div className="message-head">
            <AuthorButton m={m} enabled={canOpenPerson} open={actions.openPerson}>
              <strong>{name}</strong>
            </AuthorButton>
            {m.webhook && !m.deleted && <WebhookTag />}
            <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
            {m.pinned && <PinnedMark />}
            {saved && <SavedMark />}
            {reminder && <ReminderMark at={reminder} />}
          </div>
        )}
        {!m.deleted && <MessageTools {...props} />}
        <MessageBody {...props} />
        {(m.reactions?.length ?? 0) > 0 && (
          <div className="reactions" aria-label={t('communities.reactions')}>
            {m.reactions!.map((r) => (
              <ReactionButton
                key={r.emoji}
                reaction={r}
                load={() => actions.reactors(m.id, r.emoji)}
                onToggle={() => actions.toggleReaction(m, r.emoji)}
              />
            ))}
          </div>
        )}
        {hasThreads && m.thread && (
          <button
            type="button"
            className={threadOpen ? 'thread-summary open' : 'thread-summary'}
            onClick={() => actions.openThread(m)}
          >
            <Icon name="thread" />
            <strong>{repliesText(m.thread.replies)}</strong>
            <span className="muted">
              {t('communities.lastReply', { value: agoText(m.thread.last_at) })}
            </span>
            {m.thread.following && m.thread.unread > 0 && (
              <span className="thread-new">
                {t('communities.new', { unread: m.thread.unread })}
              </span>
            )}
          </button>
        )}
      </div>
    </li>
  )
})

/**
 * An author's name or picture as a button that opens their card (ADR 0069).
 * The picture is a second way for the pointer only: the name is the one in
 * the tab order.
 */
function AuthorButton({
  m,
  enabled,
  open,
  picture,
  children,
}: {
  m: Message
  enabled: boolean
  open: RowActions['openPerson']
  picture?: boolean
  children: ReactNode
}) {
  const author = m.author
  if (!enabled || !author || m.deleted) return <>{children}</>
  return (
    <button
      type="button"
      className={picture ? 'author-button picture' : 'author-button'}
      aria-haspopup="dialog"
      tabIndex={picture ? -1 : undefined}
      aria-hidden={picture || undefined}
      onClick={(e) => open(author, e.currentTarget)}
    >
      {children}
    </button>
  )
}
