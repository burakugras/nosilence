// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from './EmptyState'

/** By itself after this long, then every last one of these (ms). */
const AGAIN_MS = [3000, 8000, 20_000]

/**
 * In the place of what could not be loaded (ADR 0185). Not having heard is
 * not "there is none": it says so, tries again by itself and when the
 * connection is back, and offers a button.
 */
export function LoadFailed({
  again,
  className,
}: {
  again: () => void
  /** As an `EmptyState`'s: "compact" for a list in settings, "small" in a panel. */
  className?: string
}) {
  const { t } = useTranslation()
  const latest = useRef(again)
  useEffect(() => {
    latest.current = again
  })
  useEffect(() => {
    let tries = 0
    let timer: number
    const wait = () => {
      timer = window.setTimeout(
        () => {
          latest.current()
          wait()
        },
        AGAIN_MS[Math.min(tries++, AGAIN_MS.length - 1)],
      )
    }
    wait()
    const now = () => latest.current()
    window.addEventListener('online', now)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', now)
    }
  }, [])
  return (
    <div className={className ? 'broken-part within' : 'broken-part'} role="status">
      <EmptyState className={className}>
        <p>
          <strong>{t('ui.couldNotLoad')}</strong>
        </p>
        <p>{t('ui.couldNotLoadHint')}</p>
        <div className="row-buttons">
          <button type="button" onClick={again}>
            {t('ui.tryAgain')}
          </button>
        </div>
      </EmptyState>
    </div>
  )
}
