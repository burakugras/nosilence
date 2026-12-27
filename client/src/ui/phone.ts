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
}

export const usePhone = () =>
  useSyncExternalStore((l) => {
    phone?.addEventListener('change', l)
    return () => phone?.removeEventListener('change', l)
  }, isPhone)
