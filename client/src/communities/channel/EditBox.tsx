// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/http'
import type { Message } from '../../api/messages'
import { notAllowed } from '../../automod/match'
import { FormMessage } from '../../components/Field'
import { MAX_MESSAGE, messageError } from '../../validation'
import { toTyped } from '../customEmojiText'
import { formatShortcut } from '../format'

/** Changed and left by a click elsewhere, by message: there again next time. */
const leftEdits = new Map<string, string>()

/**
 * Edits the user's own message in place: Enter saves, Escape cancels wherever
 * the focus is, and so does a click elsewhere, which keeps what was changed
 * for the next time (ADR 0179).
 */
export function EditBox({
  message,
  edit,
  onDone,
  wordFilter,
}: {
  message: Message
  edit: (id: string, text: string) => Promise<Message>
  onDone: (edited?: Message) => void
  wordFilter?: (text: string) => string | null
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(() => leftEdits.get(message.id) ?? toTyped(message.text))
  const [error, setError] = useState<string>()
  const box = useRef<HTMLDivElement>(null)

  // The whole box and its hint stay in sight, when it opens on the last message
  // and as it grows (ADR 0209).
  useLayoutEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' })
  }, [text, error])

  const leave = useRef<(keep: boolean) => void>(() => {})
  useEffect(() => {
    leave.current = (keep) => {
      if (keep && text !== toTyped(message.text)) leftEdits.set(message.id, text)
      else leftEdits.delete(message.id)
      onDone()
    }
  })
  useEffect(() => {
    // What is open over the page (a menu, a dialog) has the key and the click first.
    const over = '[role="dialog"], [role="alertdialog"]'
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector(over)) return
      // Not also "all read" or the end of a reply.
      e.preventDefault()
      e.stopPropagation()
      leave.current(false)
    }
    const onDown = (e: globalThis.MouseEvent) => {
      const at = e.target as Element
      if (box.current?.contains(at) || at.closest?.(over)) return
      // A scroll bar: the user looks around while editing.
      const { left } = at.getBoundingClientRect()
      if (at.clientWidth > 0 && e.clientX - left > at.clientLeft + at.clientWidth) return
      leave.current(true)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
    }
  }, [])

  async function save() {
    const problem = messageError(text)
    if (problem) return setError(problem)
    if (text.trim() === toTyped(message.text)) return leave.current(false)
    const listed = wordFilter?.(text)
    if (listed) return setError(notAllowed(listed))
    try {
      const edited = await edit(message.id, text.trim())
      leftEdits.delete(message.id)
      onDone(edited)
    } catch (e) {
      setError(
        e instanceof ApiError
          ? (e.field('text') ?? e.message)
          : t('communities.couldNotSaveTheEdit'),
      )
    }
  }

  return (
    <div className="edit-box" ref={box}>
      <textarea
        aria-label={t('communities.editMessage')}
        value={text}
        maxLength={MAX_MESSAGE}
        rows={2}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (formatShortcut(e, setText)) return
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
      />
      <span className="muted">
        {t('communities.enterToSaveEscapeTo')}{' '}
        {message.edits_left === 1
          ? t('communities.lastEdit')
          : t('communities.editsLeft', { count: message.edits_left ?? 3 })}
      </span>
      <FormMessage reserve={false} text={error} />
    </div>
  )
}
