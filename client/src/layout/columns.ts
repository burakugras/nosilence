// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Columns the user can widen (ADR 0158): the channel list and an open thread.
 * Kept on this device and put on <html> as --side-chosen and --thread-chosen,
 * which tokens.css and threads.css (styles/) read and hold within what the
 * window has room for.
 */
export type Column = 'side' | 'thread'

export const LIMITS: Record<Column, { least: number; most: number; usual: number }> = {
  side: { least: 220, most: 400, usual: 264 },
  thread: { least: 320, most: 800, usual: 440 },
}

const storageKey = (column: Column) => `nosilence.column.${column}`

export const withinLimits = (column: Column, width: number) =>
  Math.round(Math.min(LIMITS[column].most, Math.max(LIMITS[column].least, width)))

/** Shows a width; `undefined` is the app's own. */
export function showColumn(column: Column, width: number | undefined) {
  const { style } = document.documentElement
  if (width === undefined) style.removeProperty(`--${column}-chosen`)
  else style.setProperty(`--${column}-chosen`, `${withinLimits(column, width)}px`)
}

/** Shows it and keeps it for the next start. */
export function setColumn(column: Column, width: number | undefined) {
  showColumn(column, width)
  try {
    if (width === undefined) localStorage.removeItem(storageKey(column))
    else localStorage.setItem(storageKey(column), String(withinLimits(column, width)))
  } catch {
    // Not stored: it lasts until the app restarts.
  }
}

/** Call once at start. */
export function startColumns() {
  for (const column of Object.keys(LIMITS) as Column[]) {
    try {
      const width = Number(localStorage.getItem(storageKey(column)))
      if (width > 0) showColumn(column, width)
    } catch {
      // Storage off: the app's own widths.
    }
  }
}
