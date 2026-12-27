// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import { isVideo, type AttachmentMeta } from './files'
import { useOpened } from './useOpened'

const FOCUSABLE = 'button:not([disabled]), a[href], video'

/**
 * A message's pictures at full size, over everything (ADR 0113): its name, where
 * it is among them, Save and Close at the top; ←/→ (and the side buttons) step
 * through them. Escape, Close or a click beside the picture closes it; Tab
 * stays inside, and focus goes back to the picture that opened it.
 *
 * The media gallery (ADR 0162) opens its pictures and videos here too, each
 * with who sent it and a way to its message.
 *
 * Keys are taken here first: in a message, Escape and the arrows otherwise
 * belong to the message list.
 */
export function Viewer({
  items,
  index,
  about,
  onIndex,
  onShow,
  onClose,
}: {
  items: AttachmentMeta[]
  index: number
  /** Who sent it and when, where the message is not beside it (the gallery). */
  about?: string
  onIndex: (index: number) => void
  /** Goes to the message it came with (the gallery). */
  onShow?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const meta = items[index]
  const { src, failed } = useOpened(meta, true)
  const ref = useRef<HTMLDivElement>(null)
  const many = items.length > 1
  const step = (by: number) => onIndex((index + by + items.length) % items.length)

  useEffect(() => {
    const opener = document.activeElement
    ref.current?.querySelector<HTMLElement>('.attachment-viewer-close')?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    e.stopPropagation()
    const take = (run: () => void) => {
      e.preventDefault()
      run()
    }
    if (e.key === 'Escape') return take(onClose)
    if (many && e.key === 'ArrowLeft') return take(() => step(-1))
    if (many && e.key === 'ArrowRight') return take(() => step(1))
    if (e.key !== 'Tab' || !ref.current) return
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length
    take(() => items[next]?.focus())
  }

  return createPortal(
    <div
      ref={ref}
      className="attachment-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={meta.name}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        // Not to the message it came from (the portal still passes it there).
        e.stopPropagation()
        if (
          e.target === e.currentTarget ||
          (e.target as HTMLElement).matches('.attachment-viewer-stage')
        )
          onClose()
      }}
    >
      <div className="attachment-viewer-bar">
        <div className="attachment-viewer-what">
          <span className="attachment-viewer-name">{meta.name}</span>
          {many && (
            <span className="attachment-viewer-count">
              {t('attachments.position', { n: index + 1, count: items.length })}
            </span>
          )}
          {about && <span className="attachment-viewer-about">{about}</span>}
        </div>
        {onShow && (
          <button type="button" className="attachment-viewer-save" onClick={onShow}>
            <Icon name="chat" /> {t('media.showInChat')}
          </button>
        )}
        {src && (
          <a className="attachment-viewer-save" href={src} download={meta.name}>
            <Icon name="download" /> {t('attachments.save')}
          </a>
        )}
        <button
          type="button"
          className="attachment-viewer-close"
          aria-label={t('attachments.close')}
          title={t('attachments.close')}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="attachment-viewer-stage">
        {src ? (
          isVideo(meta.type) ? (
            <video key={meta.id} src={src} controls autoPlay aria-label={meta.name} />
          ) : (
            <img src={src} alt={meta.name} />
          )
        ) : (
          <span className="attachment-viewer-note">
            {failed ? t('attachments.couldNotOpen') : t('attachments.opening')}
          </span>
        )}
      </div>
      {many && (
        <>
          <button
            type="button"
            className="attachment-viewer-step previous"
            aria-label={t('attachments.previous')}
            title={t('attachments.previous')}
            onClick={() => step(-1)}
          >
            <Icon name="chevron" />
          </button>
          <button
            type="button"
            className="attachment-viewer-step next"
            aria-label={t('attachments.next')}
            title={t('attachments.next')}
            onClick={() => step(1)}
          >
            <Icon name="chevron" />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
