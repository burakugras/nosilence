// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import type { Message } from '../api/messages'
import { Avatar } from '../ui/Avatar'
import { agoText, repliesText, threadTitle } from './threads'

/**
 * A channel's threads (ADR 0040), the latest reply first: each with its
 * title, reply count and, for the ones the reader follows, unread replies.
 * A click opens the thread.
 */
export function ThreadsPanel({
  threads,
  onOpen,
}: {
  threads: Message[] | 'error' | undefined
  onOpen: (root: Message) => void
}) {
  return (
    <div className="pins-panel threads-panel">
      <h2>Threads</h2>
      {threads === undefined ? (
        <Skeleton kind="messages" rows={3} />
      ) : threads === 'error' ? (
        <p className="muted">Could not load the threads.</p>
      ) : threads.length === 0 ? (
        <p className="muted">No threads yet. Start one from any message.</p>
      ) : (
        <ol>
          {threads.map((m) => {
            const title = threadTitle(m)
            const t = m.thread
            const unread = t?.following ? t.unread : 0
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className="pin-item"
                  aria-label={`${title}. ${repliesText(t?.replies ?? 0)}${unread ? `, ${unread} new` : ''}. Open the thread`}
                  onClick={() => onOpen(m)}
                >
                  <Avatar
                    id={m.author?.id ?? 'deleted'}
                    name={m.author?.display_name ?? 'Deleted user'}
                    size="small"
                    avatar={m.author?.avatar}
                  />
                  <span className="pin-body">
                    <span className="pin-head">
                      <strong className="thread-title">{title}</strong>
                      {unread > 0 && <span className="thread-new">{unread} new</span>}
                    </span>
                    <span className="pin-text">
                      {repliesText(t?.replies ?? 0)}
                      {t && ` · last reply ${agoText(t.last_at)}`}
                      {t?.following && ' · following'}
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
