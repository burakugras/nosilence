// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * The top of a conversation's history (ADR 0074): the other person large,
 * or a group's people, and that only they can read it.
 */
import type { ConversationSummary } from '../api/conversations'
import { Avatar, FigureBand } from '../ui/Avatar'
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
  const { t } = useTranslation()
  const others = conversation.members.filter((m) => m.id !== currentUserId)
  const direct = conversation.kind === 'direct'
  const other = others[0]
  return (
    <div className="conversation-start">
      {/* The other person's colours (a group's own), the faces over its edge (ADR 0093). */}
      <FigureBand id={direct && other ? other.id : conversation.id} className="start-band" />
      <span className={direct ? 'start-faces one' : 'start-faces'} aria-hidden="true">
        {others.slice(0, 4).map((m) => (
          <Avatar key={m.id} id={m.id} name={m.display_name} avatar={m.avatar} size="large" />
        ))}
      </span>
      <h2>{title}</h2>
      {direct && other?.username && <p className="start-handle">@{other.username}</p>}
      <p>
        {direct
          ? t('social.thisIsTheStartOf', { value: other?.display_name ?? title })
          : t('social.groupStart', { names: others.map((m) => m.display_name).join(', ') })}
      </p>
      <p className="start-note">
        <Icon name="lock" /> {t('social.onlyThePeopleHereCan')}
      </p>
    </div>
  )
}
