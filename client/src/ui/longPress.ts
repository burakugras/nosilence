// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, type RefObject } from 'react'

const HOLD_MS = 450
/** A finger is never quite still; further than this it scrolls. */
const SLIP_PX = 10

/**
 * A finger held on something inside `ref` that matches `selector` calls
 * `onHold` with it (ADR 0164). The click and the system's own menu that would
 * follow are left out. A mouse or pen does nothing here.
 */
export function useLongPress(
  ref: RefObject<HTMLElement | null>,
  selector: string,
  onHold: RefObject<(el: HTMLElement) => void>,
) {
  useEffect(() => {
    const box = ref.current
    if (!box) return
    let timer: number | undefined
    let from = { x: 0, y: 0 }
    let touched = false
    let held = false
    const stop = () => window.clearTimeout(timer)
    const down = (e: PointerEvent) => {
      stop()
      held = false
      touched = e.pointerType === 'touch'
      const target = e.target as Element
      // Text being written, and a sheet that is open, keep their own.
      if (!touched || !e.isPrimary || target.closest('input, textarea, video, [role="dialog"]'))
        return
      const el = target.closest<HTMLElement>(selector)
      if (!el) return
      from = { x: e.clientX, y: e.clientY }
      timer = window.setTimeout(() => {
        navigator.vibrate?.(10)
        onHold.current(el)
        held = true
      }, HOLD_MS)
    }
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLIP_PX) stop()
    }
    // Before the click and the mouse events that would follow: those would
    // open a link held, or close the menu that was just opened.
    const end = (e: TouchEvent) => {
      stop()
      if (held && e.cancelable) e.preventDefault()
      held = false
    }
    const menu = (e: Event) => {
      if (touched && !(e.target as Element).closest('input, textarea')) e.preventDefault()
    }
    box.addEventListener('pointerdown', down)
    box.addEventListener('pointermove', move)
    box.addEventListener('pointerup', stop)
    box.addEventListener('pointercancel', stop)
    box.addEventListener('touchend', end)
    box.addEventListener('contextmenu', menu)
    return () => {
      stop()
      box.removeEventListener('pointerdown', down)
      box.removeEventListener('pointermove', move)
      box.removeEventListener('pointerup', stop)
      box.removeEventListener('pointercancel', stop)
      box.removeEventListener('touchend', end)
      box.removeEventListener('contextmenu', menu)
    }
  }, [ref, selector, onHold])
}
