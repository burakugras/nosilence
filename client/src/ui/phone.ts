// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the app is on a phone, and whether it is touched (ADR 0164). A
 * phone is narrow *and* touched: a narrow window on a computer keeps its own
 * layout. Both are put on <html> as data-phone and data-touch for phone.css.
 */
import { useSyncExternalStore } from 'react'

const TOUCH = '(hover: none) and (pointer: coarse)'
// Upright, or on its side.
const PHONE = `${TOUCH} and (max-width: 560px), ${TOUCH} and (max-width: 950px) and (max-height: 480px)`

const query = (q: string) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(q)
    : undefined
const phone = query(PHONE)
const touch = query(TOUCH)

export const isPhone = () => !!phone?.matches
export const isTouch = () => !!touch?.matches

/** Call once at start. */
export function startPhone() {
  const show = () => {
    document.documentElement.toggleAttribute('data-phone', isPhone())
    document.documentElement.toggleAttribute('data-touch', isTouch())
  }
  show()
  phone?.addEventListener('change', show)
  touch?.addEventListener('change', show)
  if (window.visualViewport) keepAboveKeyboard(window.visualViewport)
}

/** Less than this is a browser's bar coming or going, not a keyboard. */
const KEYBOARD_PX = 120

/**
 * An iPhone's keyboard lies over the page and pushes it up, header and all;
 * Android's makes the page shorter (index.html). Told in CSS how high it is
 * (--keyboard), the app ends above it, and the page is put back.
 */
export function keepAboveKeyboard(seen: VisualViewport) {
  const root = document.documentElement
  const fit = () => {
    // Zoomed in, less is seen without any keyboard.
    const hidden = isTouch() && seen.scale < 1.05 ? Math.round(root.clientHeight - seen.height) : 0
    const open = hidden > KEYBOARD_PX
    root.toggleAttribute('data-keyboard', open)
    if (open) root.style.setProperty('--keyboard', `${hidden}px`)
    else root.style.removeProperty('--keyboard')
    if (open && window.scrollY > 0) window.scrollTo(0, 0)
  }
  seen.addEventListener('resize', fit)
  seen.addEventListener('scroll', fit)
}

export const usePhone = () =>
  useSyncExternalStore((l) => {
    phone?.addEventListener('change', l)
    return () => phone?.removeEventListener('change', l)
  }, isPhone)
