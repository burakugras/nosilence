// SPDX-License-Identifier: AGPL-3.0-only
/** The colours of the circles in the pattern band and in a lobby's band (ADR 0055, 0177). */
export const PATTERN_FILLS = {
  // The quiet circles: two shades of the accent, not the background's own
  // grey, which they used to blend into (Burak, 2026-12-24).
  d1: 'color-mix(in srgb, var(--accent) 22%, var(--bg-main))',
  d2: 'color-mix(in srgb, var(--accent) 38%, var(--bg-main))',
  p1: 'var(--pattern-1)',
  p2: 'var(--pattern-2)',
  p3: 'var(--pattern-3)',
  p4: 'var(--pattern-4)',
  // A community's lobby sets its own colour (ADR 0072).
  live: 'var(--pattern-live, var(--accent))',
}

export type PatternFill = keyof typeof PATTERN_FILLS
