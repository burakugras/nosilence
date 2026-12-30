// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { dismissToast, useToasts } from './toasts'
import { Icon } from './Icon'

/** The lowest a toast sits over the window's bottom edge (also in styles/loading.css). */
const LOWEST = 136
const GAP = 12

/**
 * Where toasts show (ADR 0070): bottom centre above the composer, over
 * everything; above whatever opens over the composer too, such as the
 * scheduled messages (ADR 0152). Read out
 * politely; errors at once. Live regions without a role, so an empty one is
 * never taken for the page's own alert or status.
 */
export function Toaster() {
  const toasts = useToasts()
  const ref = useRef<HTMLDivElement>(null)
  const showing = toasts.length > 0

  // While a toast shows, it keeps clear of the composer area's top edge.
  useLayoutEffect(() => {
    const el = ref.current
    const area = document.querySelector('.composer-area')
    if (!el || !showing || !area) return
    const place = () => {
      const over = window.innerHeight - area.getBoundingClientRect().top + GAP
      el.style.bottom = `${Math.max(LOWEST, over)}px`
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    observer?.observe(area)
    window.addEventListener('resize', place)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      el.style.bottom = ''
    }
  }, [showing])

  return (
    <div ref={ref} className="toaster">
      <div aria-live="polite" className="toaster-region">
        {toasts
          .filter((t) => t.kind === 'info')
          .map((t) => (
            <ToastView key={t.id} id={t.id} text={t.text} kind="info" />
          ))}
      </div>
      <div aria-live="assertive" className="toaster-region">
        {toasts
          .filter((t) => t.kind === 'error')
          .map((t) => (
            <ToastView key={t.id} id={t.id} text={t.text} kind="error" />
          ))}
      </div>
    </div>
  )
}

function ToastView({ id, text, kind }: { id: number; text: string; kind: 'info' | 'error' }) {
  const { t } = useTranslation()
  return (
    <div className={`toast ${kind}`}>
      <span>{text}</span>
      <button
        type="button"
        className="toast-close"
        aria-label={t('ui.dismiss')}
        onClick={() => dismissToast(id)}
      >
        <Icon name="close" />
      </button>
    </div>
  )
}
