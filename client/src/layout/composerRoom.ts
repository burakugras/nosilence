// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How tall the message boxes on the page are, as --composer-room on <html>:
 * the small stage (ADR 0163) stays above them, a thread's too.
 */
const heights = new Map<Element, number>()

function show() {
  const { style } = document.documentElement
  if (heights.size === 0) style.removeProperty('--composer-room')
  else style.setProperty('--composer-room', `${Math.max(...heights.values())}px`)
}

/** A `ref` for a message box. */
export function measureComposer(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === 'undefined') return
  const watch = new ResizeObserver(() => {
    heights.set(el, el.offsetHeight)
    show()
  })
  watch.observe(el)
  return () => {
    watch.disconnect()
    heights.delete(el)
    show()
  }
}
