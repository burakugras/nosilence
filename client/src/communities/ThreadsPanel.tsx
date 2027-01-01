// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Awaited } from '../ui/Awaited'
import type { Message } from '../api/messages'
import { Avatar } from '../ui/Avatar'
import { agoText, repliesText, threadTitle } from './threads'
import { EmptyState } from '../ui/EmptyState'

/**
 * A channel's threads (ADR 0040), the latest reply first: each with its
 * title, reply count and, for the ones the reader follows, unread replies.
 * A click opens the thread.
 */
export function ThreadsPanel({
  threads,
  onOpen,
  onAgain,
}: {
  threads: Message[] | 'error' | undefined
  onOpen: (root: Message) => void
  /** They did not come: asked for again. */
  onAgain: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="pins-panel threads-panel">
      <h2>{t('communities.threads')}</h2>
      {threads === undefined || threads === 'error' ? (
        <Awaited
          failed={threads === 'error'}
          again={onAgain}
          kind="messages"
          rows={3}
          className="small"
        />
      ) : threads.length === 0 ? (
        <EmptyState className="small">
          <p>{t('communities.noThreadsYetStartOne')}</p>
        </EmptyState>
      ) : (
        <ol>
          {threads.map((m) => {
            const title = threadTitle(m)
            const thread = m.thread
            const unread = thread?.following ? thread.unread : 0
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className="pin-item"
                  aria-label={`${title}. ${repliesText(thread?.replies ?? 0)}${unread ? t('communities.commaNew', { count: unread }) : ''}. ${t('communities.openTheThread')}`}
                  onClick={() => onOpen(m)}
                >
                  <Avatar
                    id={m.author?.id ?? 'deleted'}
                    name={m.webhook?.name ?? m.author?.display_name ?? t('communities.deletedUser')}
                    size="small"
                    avatar={m.author?.avatar}
                  />
                  <span className="pin-body">
                    <span className="pin-head">
                      <strong className="thread-title">{title}</strong>
                      {unread > 0 && (
                        <span className="thread-new">{t('communities.new', { unread })}</span>
                      )}
                    </span>
                    <span className="pin-text">
                      {repliesText(thread?.replies ?? 0)}
                      {thread && t('communities.lastReply2', { value: agoText(thread.last_at) })}
                      {thread?.following && t('communities.following2')}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
