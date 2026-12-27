// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { usePhone } from './phone'
import { SheetBackdrop } from './SheetBackdrop'

/**
 * A row of icon buttons that a phone has no room for (ADR 0164): there one
 * button opens them as a list from the bottom, each with its name. Elsewhere
 * they are simply shown.
 */
export function ToolSheet({
  label,
  icon = 'more',
  news = false,
  children,
}: {
  label: string
  icon?: IconName
  /** Something new behind it: a dot on the button. */
  news?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  // The list itself, not its search field: that would bring up the keyboard.
  useEffect(() => {
    if (open) sheet.current?.focus()
  }, [open])

  if (!phone) return <>{children}</>
  return (
    <>
      <button
        ref={button}
        type="button"
        className={news ? 'icon-button sheet-button has-news' : 'icon-button sheet-button'}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={icon} />
      </button>
      {createPortal(
        <>
          {open && (
            <SheetBackdrop
              onClose={() => {
                setOpen(false)
                button.current?.focus()
              }}
            />
          )}
          {/* Kept while closed: a menu one of them opened lives on. */}
          <div
            ref={sheet}
            className="tool-sheet"
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            hidden={!open}
            onClick={(e) => {
              const picked = (e.target as Element).closest('button')
              if (picked && !picked.closest('[role="search"]')) setOpen(false)
            }}
            onSubmit={() => setOpen(false)}
          >
            {children}
          </div>
        </>,
        document.body,
      )}
    </>
  )
}
