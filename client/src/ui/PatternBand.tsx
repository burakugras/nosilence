// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pattern band (ADR 0055): rows of circles going off its edges, the lower
 * ones in the theme's pattern colours and one in the accent, breathing as if
 * someone is talking. Decorative; it fills its (positioned) parent.
 * The circles grow with the parent (a lobby, the sign-in side).
 */
const BAND = (() => {
  const circle = (x: number, y: number, r: number) =>
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
  const groups: Record<string, string[]> = {
    d1: [],
    d2: [],
    p1: [],
    p2: [],
    p3: [],
    p4: [],
    live: [],
  }
  const order = ['p4', 'p2', 'd2', 'p1', 'p3', 'p2', 'd1', 'p4', 'p1', 'p3', 'live']
  for (let row = 0; row < 4; row++) {
    const y = 20 + row * 66
    for (let i = -1; i < 11; i++) {
      const x = i * 66 + (row % 2 ? 33 : 0)
      const key = row >= 2 ? order[(i + 1 + row * 3) % order.length] : (i + row) % 2 ? 'd1' : 'd2'
      groups[key].push(circle(x, y, 33))
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.join('')]))
})()

const FILLS: Record<string, string> = {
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

export function PatternBand() {
  return (
    <svg
      className="pattern-band"
      viewBox="0 0 700 250"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      {Object.entries(BAND).map(([key, d]) => (
        <path
          key={key}
          d={d}
          style={{ fill: FILLS[key] }}
          className={key === 'live' ? 'breathing' : undefined}
        />
      ))}
    </svg>
  )
}
