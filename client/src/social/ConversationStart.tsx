// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The top of a conversation's history (ADR 0074): the other person large,
 * or a group's people, and that only they can read it.
 */
import type { ConversationSummary } from '../api/conversations'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'

export function ConversationStart({
  conversation,
  title,
  currentUserId,
}: {
  conversation: ConversationSummary
  title: string
  currentUserId: string
}) {
  const others = conversation.members.filter((m) => m.id !== currentUserId)
  const direct = conversation.kind === 'direct'
  const other = others[0]
  return (
    <div className="conversation-start">
      <span className={direct ? 'start-faces one' : 'start-faces'} aria-hidden="true">
        {others.slice(0, 4).map((m) => (
          <Avatar key={m.id} id={m.id} name={m.display_name} avatar={m.avatar} size="large" />
        ))}
      </span>
      <h2>{title}</h2>
      {direct && other?.username && <p className="start-handle">@{other.username}</p>}
      <p>
        {direct
          ? `This is the start of your conversation with ${other?.display_name ?? title}.`
          : `This is the start of the group, with ${others.map((m) => m.display_name).join(', ')}.`}
      </p>
      <p className="start-note">
        <Icon name="lock" /> Only the people here can read it: messages are end-to-end encrypted.
      </p>
    </div>
  )
}
