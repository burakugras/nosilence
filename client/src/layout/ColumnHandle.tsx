// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS, setColumn, showColumn, withinLimits, type Column } from './columns'

const STEP = 16

/**
 * The edge of a column, dragged to make it wider or narrower (ADR 0158).
 * ←/→ do the same by keyboard, Home and End go to the limits; a double click
 * or Enter gives the usual width back. Its parent is the column.
 */
export function ColumnHandle({ column, label }: { column: Column; label: string }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(LIMITS[column].usual)
  // The list is on the left of its edge, a thread on the right.
  const direction = column === 'side' ? 1 : -1
  const measured = () => Math.round(ref.current?.parentElement?.getBoundingClientRect().width ?? 0)

  // What is said is what is seen: the window may leave less than was chosen.
  useEffect(() => {
    const parent = ref.current?.parentElement
    if (!parent || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setWidth(measured()))
    watch.observe(parent)
    return () => watch.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`column-handle ${column}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={LIMITS[column].least}
      aria-valuemax={LIMITS[column].most}
      aria-valuenow={withinLimits(column, width)}
      title={t('layout.dragToResize')}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        const handle = e.currentTarget
        const from = e.clientX
        const start = measured()
        let now: number | undefined
        const move = (m: PointerEvent) => {
          now = withinLimits(column, start + (m.clientX - from) * direction)
          showColumn(column, now)
        }
        const end = () => {
          handle.removeEventListener('pointermove', move)
          handle.removeEventListener('pointerup', end)
          handle.removeEventListener('pointercancel', end)
          delete handle.dataset.dragging
          // A click alone changes nothing.
          if (now !== undefined) setColumn(column, now)
        }
        handle.setPointerCapture?.(e.pointerId)
        handle.dataset.dragging = 'true'
        handle.addEventListener('pointermove', move)
        handle.addEventListener('pointerup', end)
        handle.addEventListener('pointercancel', end)
      }}
      onDoubleClick={() => setColumn(column, undefined)}
      onKeyDown={(e) => {
        const to = {
          ArrowLeft: measured() - STEP * direction,
          ArrowRight: measured() + STEP * direction,
          Home: LIMITS[column].least,
          End: LIMITS[column].most,
        }[e.key]
        if (to === undefined && e.key !== 'Enter') return
        e.preventDefault()
        setColumn(column, to)
      }}
    />
  )
}
