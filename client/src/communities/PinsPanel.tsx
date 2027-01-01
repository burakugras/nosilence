// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { Awaited } from '../ui/Awaited'
import { EmptyState } from '../ui/EmptyState'
import { useEffect, useState } from 'react'
import type { Message } from '../api/messages'
import { isVoice } from '../attachments/files'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { when } from './when'
import { plainText } from './format'

/**
 * The pinned messages of a channel or conversation (ADR 0023), the latest
 * pinned first. A click on one jumps to it; those who may pin can unpin here.
 */
export function PinsPanel({
  pins,
  canPin,
  onJump,
  onUnpin,
  onAgain,
}: {
  pins: Message[] | 'error' | undefined
  canPin: boolean
  onJump: (id: string) => void
  onUnpin: (m: Message) => void
  /** They did not come: asked for again. */
  onAgain: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="pins-panel">
      <h2>{t('communities.pinnedMessages')}</h2>
      {pins === undefined || pins === 'error' ? (
        <Awaited
          failed={pins === 'error'}
          again={onAgain}
          kind="messages"
          rows={3}
          className="small"
        />
      ) : pins.length === 0 ? (
        <EmptyState className="small">
          <p className="muted">{t('communities.noPinnedMessagesYet')}</p>
        </EmptyState>
      ) : (
        <ol>
          {pins.map((m) => {
            const name = m.webhook?.name ?? m.author?.display_name ?? t('communities.deletedUser')
            const text = plainText(m.text) || filesLabel(m)
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className="pin-item"
                  // The name holds the visible text (WCAG 2.5.3, ADR 0059).
                  aria-label={t('communities.showTheMessage', {
                    name,
                    value: when(m.inserted_at),
                    text,
                  })}
                  onClick={() => onJump(m.id)}
                >
                  <Avatar
                    id={m.author?.id ?? 'deleted'}
                    name={name}
                    size="small"
                    avatar={m.author?.avatar}
                  />
                  <span className="pin-body">
                    <span className="pin-head">
                      <strong>{name}</strong>{' '}
                      <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
                    </span>{' '}
                    <span className="pin-text">{text}</span>
                  </span>
                </button>
                {canPin && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t('communities.unpinSMessage', { name })}
                    title={t('communities.unpin')}
                    onClick={() => onUnpin(m)}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/**
 * Always above the messages while the channel has pins (ADR 0023, Burak): one
 * pinned message at a time, the latest pinned first, a mark for each on the
 * left. A click shows that message and moves on to the next.
 */
export function PinnedBar({ pins, onJump }: { pins: Message[]; onJump: (id: string) => void }) {
  const { t } = useTranslation()
  const [step, setStep] = useState(0)
  // Held while the pointer or the focus is on the bar, so it does not change under them.
  const [held, setHeld] = useState(false)
  const at = step % pins.length
  // Moves on by itself every few seconds (Burak); a click moves on and restarts the wait.
  useEffect(() => {
    if (pins.length < 2 || held) return
    const t = window.setTimeout(() => setStep((s) => s + 1), PINNED_ROTATE_MS)
    return () => window.clearTimeout(t)
  }, [step, pins.length, held])
  const m = pins[at]
  const name = m.webhook?.name ?? m.author?.display_name ?? t('communities.deletedUser')
  const shown = (plainText(m.text) || filesLabel(m)).replace(/\s+/g, ' ')
  return (
    <div
      className="pinned-bar"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="pinned-marks" aria-hidden="true">
        {pins.map((p, i) => (
          <i key={p.id} className={i === at ? 'on' : undefined} />
        ))}
      </span>
      <button
        type="button"
        className="pinned-current"
        // The name holds the visible text (WCAG 2.5.3, ADR 0059).
        aria-label={t('communities.pinnedMessageOf', {
          value: at + 1,
          length: pins.length,
          name,
          shown,
        })}
        onClick={() => {
          onJump(m.id)
          setStep(at + 1)
        }}
      >
        <Icon name="pin" />
        {/* Keyed, so each change fades in. */}
        <span className="pinned-shown" key={m.id}>
          <strong>{name}</strong> <span className="text">{shown}</span>
        </span>
      </button>
      {pins.length > 1 && (
        <span className="pinned-count" aria-hidden="true">
          {at + 1}/{pins.length}
        </span>
      )}
    </div>
  )
}

/** How long the bar shows one pinned message before the next. */
export const PINNED_ROTATE_MS = 5000

/** The small pin next to a pinned message's time (or in the gutter of a grouped line). */
export function PinnedMark() {
  const { t } = useTranslation()
  return (
    <span
      className="pinned-mark"
      role="img"
      aria-label={t('communities.pinned')}
      title={t('communities.pinned')}
    >
      <Icon name="pin" />
    </span>
  )
}

/** What a message without text shows: a voice message (ADR 0046) or a file. */
const filesLabel = (m: Message) =>
  m.sticker
    ? t('communities.sticker')
    : m.attachments?.some(isVoice)
      ? t('communities.voiceMessage2')
      : t('communities.attachment')
