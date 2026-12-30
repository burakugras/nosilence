// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import { usePhone } from './phone'

/** Under this the header's name had no room left beside every tool. */
const NARROW_PX = 480

/**
 * The tools of a header that are used less (ADR 0197): in a row, and in a
 * narrow header (a thread open beside the channel) behind one button, each
 * with its name. A phone has a list of all tools already (`ToolSheet`).
 */
export function MoreTools({
  label,
  news = false,
  children,
}: {
  label: string
  /** Something new behind it: a dot on the button. */
  news?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const box = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  const [asked, setOpen] = useState(false)
  const open = asked && narrow

  useLayoutEffect(() => {
    const header = box.current?.closest('header')
    if (!header || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const now = header.clientWidth > 0 && header.clientWidth < NARROW_PX
      setNarrow(now)
      if (!now) setOpen(false)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(header)
    return () => watch.disconnect()
  }, [phone])

  useEffect(() => {
    if (!open) return
    list.current?.querySelector('button')?.focus()
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (phone) return <>{children}</>
  return (
    <span ref={box} className={narrow ? 'more-tools narrow' : 'more-tools'}>
      {narrow && (
        <button
          ref={button}
          type="button"
          className={news ? 'icon-button sheet-button has-news' : 'icon-button sheet-button'}
          aria-label={label}
          title={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="more" />
        </button>
      )}
      {/* The same buttons, hidden while closed: a panel one of them opened stays. */}
      <div
        ref={list}
        className="more-list"
        role={narrow ? 'dialog' : undefined}
        aria-label={narrow ? label : undefined}
        hidden={narrow && !open}
        onClick={(e) => {
          if (!narrow || !(e.target as Element).closest('button')) return
          // Before the one that was picked hides, and the focus with it.
          button.current?.focus()
          setOpen(false)
        }}
      >
        {children}
      </div>
    </span>
  )
}
