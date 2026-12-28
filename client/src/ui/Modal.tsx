// SPDX-License-Identifier: AGPL-3.0-only
import { useScrollEdges } from './scrollEdges'
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { useOpenQuestion, type Question } from './confirm'
import { useListKeys } from './listKeys'

export type ModalSection = {
  id: string
  label: string
  danger?: boolean
  /** A small mark before the name, to find a section in a long list (ADR 0094). */
  icon?: IconName
}

/**
 * A large settings window with its sections listed on the left (user settings,
 * community settings). Escape, the close button or a click outside closes it;
 * Tab stays inside while it is open, and focus returns to where it was. The
 * list of sections is one Tab stop, moved through with the arrow keys.
 */
export function SettingsModal({
  title,
  sections,
  current,
  onSection,
  onClose,
  children,
}: {
  title: string
  sections: ModalSection[]
  current: string
  onSection: (id: string) => void
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  // The page scrolls; its foot fades while more is below (ADR 0144).
  const page = useRef<HTMLElement>(null)
  useScrollEdges(page)
  useTrappedFocus(ref, onClose, 'nav button[aria-current="page"]')
  // One stop for Tab, ↑/↓ and Home/End between the sections, as in the side
  // lists (ADR 0090, 0103); Enter opens one.
  useListKeys(nav)
  // In a narrow window the sections run across and scroll: the open one is
  // brought into sight (ADR 0157), again when a new language moves them.
  const labels = sections.map((s) => s.label).join()
  useEffect(() => {
    const show = () =>
      nav.current
        ?.querySelector('button[aria-current="page"]')
        ?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
    show()
    window.addEventListener('resize', show)
    return () => window.removeEventListener('resize', show)
  }, [current, labels])

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="settings">
          <nav aria-label={title} ref={nav}>
            <p className="section-title as-typed">{title}</p>
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                className={s.danger ? 'danger-item' : undefined}
                aria-current={s.id === current ? 'page' : undefined}
                onClick={() => onSection(s.id)}
              >
                {s.icon && <Icon name={s.icon} />}
                {s.label}
              </button>
            ))}
          </nav>
          <section
            ref={page}
            className="fade-foot"
            aria-label={sections.find((s) => s.id === current)?.label}
          >
            <button
              type="button"
              className="icon-button close"
              aria-label={t('ui.close')}
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
            {children}
          </section>
        </div>
      </div>
    </div>
  )
}

/** A small window for one task (making a poll): a title, the content, a close button. */
export function Dialog({
  title,
  onClose,
  children,
  first = 'input, textarea, select',
  className,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  /** What takes the focus on opening (a selector); the first field by default. */
  first?: string
  className?: string
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useTrappedFocus(ref, onClose, first)
  // In the body: a list whose edges fade (ADR 0088) would cut the dialog of a
  // button inside it off at the list's own edges (ADR 0179).
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        className={className ? `modal small-dialog ${className}` : 'modal small-dialog'}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t('ui.close')}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Shows the app's confirm dialog while a question is open (ADR 0097); mounted once. */
export function ConfirmHost() {
  const question = useOpenQuestion()
  return question ? <ConfirmDialog key={question.text} question={question} /> : null
}

/**
 * The app's own "are you sure?" (ADR 0097): the question, Cancel and the
 * action in words. Cancel takes the focus, so Enter alone does no harm.
 */
function ConfirmDialog({ question }: { question: Question }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const no = () => question.answer(false)
  useTrappedFocus(ref, no, '.confirm-cancel')
  // In the body as well, after the dialog that asks: over it.
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) no()
      }}
    >
      <div
        ref={ref}
        className="modal small-dialog confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-text"
      >
        <p id="confirm-text" className="confirm-text">
          {question.text}
        </p>
        <div className="dialog-actions">
          <button type="button" className="secondary confirm-cancel" onClick={no}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={question.danger ? 'danger' : undefined}
            onClick={() => question.answer(true)}
          >
            {question.action}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * Escape closes; Tab stays inside while it is open; the first element that
 * matches `first` takes the focus, and it returns where it was on closing.
 */
function useTrappedFocus(
  ref: RefObject<HTMLDivElement | null>,
  onClose: () => void,
  first: string,
) {
  const close = useRef(onClose)

  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    const opener = document.activeElement
    ref.current?.querySelector<HTMLElement>(first)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key !== 'Tab' || !ref.current) return
      const items = ref.current.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      const start = items[0]
      const end = items[items.length - 1]
      if (e.shiftKey && document.activeElement === start) {
        e.preventDefault()
        end?.focus()
      } else if (!e.shiftKey && document.activeElement === end) {
        e.preventDefault()
        start?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [ref, first])
}
