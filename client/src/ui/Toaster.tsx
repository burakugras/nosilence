// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { dismissToast, useToasts } from './toasts'
import { Icon } from './Icon'

/**
 * Where toasts show (ADR 0070): bottom centre above the composer, over everything. Read out
 * politely; errors at once. Live regions without a role, so an empty one is
 * never taken for the page's own alert or status.
 */
export function Toaster() {
  const toasts = useToasts()
  return (
    <div className="toaster">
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
