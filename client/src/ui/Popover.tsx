// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePhone } from './phone'

/** A tool folded into a narrow header's "More" (ADR 0197): that button stands for it. */
const shownFor = (anchor: HTMLElement) =>
  anchor.closest('[hidden]')?.closest('.more-tools')?.querySelector<HTMLElement>('button') ?? anchor

/**
 * A small floating panel next to `anchor` (a menu, a member card). Closes on a
 * click outside or on Escape, and gives focus back to the anchor.
 */
export function Popover({
  anchor,
  around,
  side = 'below',
  align = 'anchor',
  label,
  onClose,
  className,
  children,
}: {
  anchor: HTMLElement
  /** The box to sit above or below, when not the anchor itself (the whole composer). */
  around?: HTMLElement | null
  side?: 'below' | 'above' | 'left'
  /** Lined up with the anchor's left edge, the box's (the user panel, ADR 0099),
   * or the anchor's right edge (the send button's menu, ADR 0121). */
  align?: 'anchor' | 'box' | 'end'
  label: string
  onClose: () => void
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // On a phone it comes from the bottom, over everything (phone.css, ADR 0164).
  const phone = usePhone()

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Placed again when the panel changes size (an emoji list that loads,
    // a form that grows), so it never runs past the window.
    // An anchor that went out of sight (a message's tools hide once the
    // pointer leaves it, ADR 0120) has no box: the last one seen stands.
    let lastAnchor: DOMRect | undefined
    let lastBox: DOMRect | undefined
    const seen = (el: HTMLElement, last: DOMRect | undefined) => {
      const r = shownFor(el).getBoundingClientRect()
      return r.width === 0 && r.height === 0 && last ? last : r
    }
    const place = () => {
      const r = (lastAnchor = seen(anchor, lastAnchor))
      // Across from the anchor, but above or below the whole box around it.
      const box = around ? (lastBox = seen(around, lastBox)) : r
      const w = el.offsetWidth
      const h = el.offsetHeight
      let left =
        side === 'left'
          ? r.left - w - 8
          : align === 'box'
            ? box.left
            : align === 'end'
              ? r.right - w
              : r.left
      let top = side === 'left' ? r.top : side === 'above' ? box.top - h - 6 : box.bottom + 6
      // No room below but room above: open upwards rather than cover the anchor.
      if (side === 'below' && top + h > window.innerHeight - 8 && box.top - h - 6 >= 8)
        top = box.top - h - 6
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
      top = Math.max(8, Math.min(top, window.innerHeight - h - 8))
      el.style.left = `${left}px`
      el.style.top = `${top}px`
    }
    place()
    // Not a phone's search field: it would bring up the keyboard.
    if (phone) el.focus()
    else el.querySelector<HTMLElement>('button, a, input')?.focus()
    // And when the window does, which moves the anchor too (ADR 0157).
    window.addEventListener('resize', place)
    const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place)
    watch?.observe(el)
    return () => {
      window.removeEventListener('resize', place)
      watch?.disconnect()
    }
  }, [anchor, around, side, align, phone])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!ref.current?.contains(target) && !anchor.contains(target)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      onClose()
      shownFor(anchor).focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchor, onClose])

  const panel = (
    <div
      ref={ref}
      tabIndex={phone ? -1 : undefined}
      className={className ? `popover ${className}` : 'popover'}
      role="dialog"
      aria-label={label}
    >
      {children}
    </div>
  )
  if (!phone) return panel
  return createPortal(
    <>
      <div className="sheet-backdrop" />
      {panel}
    </>,
    document.body,
  )
}
