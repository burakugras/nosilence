// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { ReplyPreview } from '../../api/messages'
import { Avatar } from '../../ui/Avatar'
import { previewOf } from './previewOf'

/** The original a reply answers: its author and first line; a click jumps to it. */
export function ReplyQuote({
  reply,
  onJump,
}: {
  reply: ReplyPreview
  onJump: (id: string) => void
}) {
  const { t } = useTranslation()
  if (reply.deleted)
    return <p className="reply-quote deleted">{t('communities.originalMessageWasDeleted')}</p>
  const name = reply.author?.display_name ?? t('communities.deletedUser')
  const shown = previewOf(reply)
  return (
    <button
      type="button"
      className="reply-quote"
      // The name holds the visible text (WCAG 2.5.3, ADR 0059).
      aria-label={t('communities.replyToShowTheOriginal', { name, shown })}
      onClick={() => onJump(reply.id)}
    >
      <Avatar
        id={reply.author?.id ?? 'deleted'}
        name={name}
        avatar={reply.author?.avatar}
        size="small"
      />
      <strong>{name}</strong> <span className="text">{shown}</span>
    </button>
  )
}
