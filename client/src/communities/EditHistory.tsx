// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Message } from '../api/messages'
import { Popover } from '../ui/Popover'
import { toTyped } from './customEmojiText'
import type { OpenedVersion } from './channel/messageApi'
import { when } from './when'

/** How many edits a message may have (ADR 0012): `edits_left` counts down from it. */
const MAX_EDITS = 3

/**
 * A message's edit history (ADR 0122): what it says now, then each earlier
 * version, newest first, with when it was written. Edits made before the
 * history existed were not kept: that is said.
 */
export function EditHistory({
  message,
  load,
  shownTo,
}: {
  message: Message
  load: (id: string) => Promise<OpenedVersion[]>
  shownTo: 'moderators' | 'author'
}) {
  const { t } = useTranslation()
  const [versions, setVersions] = useState<OpenedVersion[] | 'failed'>()
  // Nothing in it takes focus by itself: the panel does, so Escape and the
  // keyboard work here, not in the message list behind it.
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => panel.current?.focus(), [])

  useEffect(() => {
    let live = true
    load(message.id).then(
      (v) => live && setVersions(v),
      () => live && setVersions('failed'),
    )
    return () => {
      live = false
    }
  }, [load, message.id])

  const edits = message.edits_left === undefined ? undefined : MAX_EDITS - message.edits_left
  const older = Array.isArray(versions) ? [...versions].reverse() : []

  return (
    <div className="edit-history" ref={panel} tabIndex={-1}>
      <p className="edit-history-title">{t('editHistory.title')}</p>
      {versions === undefined ? (
        <p className="muted" role="status">
          {t('editHistory.loading')}
        </p>
      ) : versions === 'failed' ? (
        <p className="edit-history-problem" role="alert">
          {t('editHistory.couldNotLoad')}
        </p>
      ) : (
        <ol className="edit-history-list">
          <li className="now">
            <p className="edit-history-when">
              {/* "Current · Today 15:01": the version shown, then when it was written. */}
              <strong>{t('editHistory.now')}</strong>
              {message.edited_at && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{when(message.edited_at)}</span>
                </>
              )}
            </p>
            <p className="edit-history-text">{toTyped(message.text)}</p>
          </li>
          {older.map((v) => (
            <li key={v.replaced_at}>
              <p className="edit-history-when">
                <span>{when(v.written_at)}</span>
              </p>
              {v.text === null ? (
                <p className="edit-history-text muted">{t('editHistory.locked')}</p>
              ) : (
                <p className="edit-history-text">{toTyped(v.text)}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      {Array.isArray(versions) && edits !== undefined && versions.length < edits && (
        <p className="edit-history-note muted">{t('editHistory.notKept')}</p>
      )}
      <p className="edit-history-note muted">
        {shownTo === 'moderators'
          ? t('editHistory.shownToModerators')
          : t('editHistory.shownToAuthor')}
      </p>
    </div>
  )
}

/** The edit history next to a message's "(edited)"; nothing once the message is gone. */
export function EditHistoryPopover({
  anchor,
  message,
  onClose,
  ...rest
}: {
  anchor: HTMLElement
  message: Message | undefined
  load: (id: string) => Promise<OpenedVersion[]>
  shownTo: 'moderators' | 'author'
  onClose: () => void
}) {
  const { t } = useTranslation()
  if (!message) return null
  return (
    <Popover
      anchor={anchor}
      label={t('editHistory.title')}
      className="edit-history-popover"
      onClose={onClose}
    >
      <EditHistory message={message} {...rest} />
    </Popover>
  )
}
