// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../ui/Icon'
import { SheetBackdrop } from '../../ui/SheetBackdrop'
import { ReactionChoices } from './Reactions'
import type { RowProps } from './rowActions'

/** What a menu opened from the sheet belongs to: its buttons are gone by then. */
const sheetAnchor = (button: HTMLElement, id: string, sheet: boolean) =>
  (sheet && document.querySelector<HTMLElement>(`#main li[data-message-id="${id}"]`)) || button

/**
 * What can be done with a message: a bar of icons while it is pointed at, or,
 * its finger held, a list from the bottom with the quick reactions on top.
 */
function ToolsFrame({
  sheet,
  onClose,
  onReact,
  mine,
  children,
}: {
  sheet: boolean
  onClose: () => void
  onReact: (emoji: string) => void
  mine: (emoji: string) => boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sheet) ref.current?.focus()
  }, [sheet])
  if (!sheet) return <div className="message-actions">{children}</div>
  return createPortal(
    <>
      <SheetBackdrop onClose={onClose} />
      <div
        ref={ref}
        className="message-sheet"
        role="dialog"
        aria-label={t('phone.messageOptions')}
        tabIndex={-1}
      >
        <ReactionChoices
          onPick={(emoji) => {
            onClose()
            if (!mine(emoji)) onReact(emoji)
          }}
        />
        <div className="message-sheet-items" onClick={onClose}>
          {children}
        </div>
      </div>
    </>,
    document.body,
  )
}

/** The buttons themselves: each only where it can be used. */
export function MessageTools({
  m,
  sheet,
  saved,
  reminder,
  editing,
  isHidden,
  currentUserId,
  canPin,
  canEdit,
  canDeleteAny,
  canSave,
  canForward,
  canReport,
  hasThreads,
  actions,
}: RowProps) {
  const { t } = useTranslation()
  return (
    <ToolsFrame
      sheet={sheet}
      onClose={actions.closeSheet}
      onReact={(emoji) => actions.toggleReaction(m, emoji)}
      mine={(emoji) => !!m.reactions?.find((r) => r.emoji === emoji)?.me}
    >
      <button
        type="button"
        className="message-action"
        aria-label={t('communities.reply')}
        title={t('communities.reply')}
        onClick={() => actions.reply(m)}
      >
        <Icon name="reply" />
      </button>
      {hasThreads && (
        <button
          type="button"
          className="message-action"
          aria-label={m.thread ? t('communities.openThread') : t('communities.startAThread')}
          title={m.thread ? t('communities.openThread') : t('communities.startAThread')}
          onClick={() => actions.openThread(m)}
        >
          <Icon name="thread" />
        </button>
      )}
      {sheet && m.text && !m.locked && !m.forged && !isHidden && (
        <button
          type="button"
          className="message-action"
          aria-label={t('phone.copyText')}
          onClick={() => actions.copy(m)}
        >
          <Icon name="copy" />
        </button>
      )}
      {canPin && (
        <button
          type="button"
          className="message-action"
          aria-label={m.pinned ? t('communities.unpinMessage') : t('communities.pinMessage')}
          title={m.pinned ? t('communities.unpinMessage') : t('communities.pinMessage')}
          onClick={() => actions.togglePin(m)}
        >
          <Icon name="pin" />
        </button>
      )}
      <button
        type="button"
        className="message-action react-action"
        aria-label={t('communities.addReaction')}
        title={t('communities.addReaction')}
        aria-haspopup="dialog"
        onClick={(e) => actions.pickReaction(m.id, sheetAnchor(e.currentTarget, m.id, sheet))}
      >
        <Icon name="smile" />
      </button>
      {canSave && !m.locked && !m.forged && (
        <button
          type="button"
          className="message-action"
          aria-label={saved ? t('communities.removeFromSaved') : t('communities.saveMessage')}
          title={saved ? t('communities.removeFromSaved') : t('communities.saveMessage')}
          aria-pressed={saved}
          onClick={() => actions.toggleSaved(m, !saved)}
        >
          <Icon name="bookmark" />
        </button>
      )}
      {canSave && !m.locked && !m.forged && (
        <button
          type="button"
          className="message-action"
          aria-label={reminder ? t('reminders.changeReminder') : t('reminders.remindMe')}
          title={reminder ? t('reminders.changeReminder') : t('reminders.remindMe')}
          aria-haspopup="dialog"
          onClick={(e) => actions.remind(m.id, sheetAnchor(e.currentTarget, m.id, sheet))}
        >
          <Icon name="clock" />
        </button>
      )}
      {canForward && !m.locked && !m.forged && !m.poll && !m.sticker && (
        <button
          type="button"
          className="message-action"
          aria-label={t('communities.forwardMessage')}
          title={t('communities.forwardMessage')}
          aria-haspopup="dialog"
          onClick={() => actions.forward(m)}
        >
          <Icon name="forward" />
        </button>
      )}
      {canEdit &&
        m.author?.id === currentUserId &&
        !editing &&
        !m.poll &&
        !m.sticker &&
        (m.edits_left ?? 1) > 0 && (
          <button
            type="button"
            className="message-action"
            aria-label={t('communities.editMessage')}
            title={t('communities.editMessage')}
            onClick={() => actions.startEdit(m.id)}
          >
            <Icon name="edit" />
          </button>
        )}
      {canReport && m.author && m.author.id !== currentUserId && (
        <button
          type="button"
          className="message-action danger"
          aria-label={t('communities.reportMessage')}
          title={t('communities.reportMessage')}
          aria-haspopup="dialog"
          onClick={() => actions.report(m)}
        >
          <Icon name="flag" />
        </button>
      )}
      {(canDeleteAny || m.author?.id === currentUserId) && (
        <button
          type="button"
          className="message-action danger"
          aria-label={t('communities.deleteMessage')}
          title={t('communities.deleteMessage')}
          onClick={() => actions.remove(m)}
        >
          <Icon name="trash" />
        </button>
      )}
    </ToolsFrame>
  )
}
