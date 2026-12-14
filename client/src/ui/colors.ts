// SPDX-License-Identifier: AGPL-3.0-only
// Fixed colours, picked by the id, so everyone (and every community) keeps theirs.
const COLORS = [
  '#6d78ff',
  '#e0679a',
  '#2fa88a',
  '#e08a3c',
  '#8f6be8',
  '#3b9edb',
  '#c2584f',
  '#7a9a2e',
]

export function colorFor(id: string) {
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return COLORS[Math.abs(hash) % COLORS.length]
}

// A person without a picture (ADR 0055): a figure in two tones of one colour.
const FIGURES: [bg: string, fg: string][] = [
  ['#c9e4f6', '#3e7cb1'],
  ['#f6b3c6', '#b5466b'],
  ['#d6ebc8', '#5c9a4c'],
  ['#ffd9a8', '#e07a3f'],
  ['#d8ccff', '#5b3fd0'],
  ['#ffe3a1', '#b07a12'],
  ['#bdebe3', '#2c8a7a'],
  ['#f3c9f0', '#9b3f94'],
]

// Hash bits are mixed (FNV-1a), so colour, shape and turn vary on their own.
function mixed(id: string) {
  let hash = 0x811c9dc5
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193)
  return hash >>> 0
}

/**
 * A person's generated picture (ADR 0068): a background, a shape in a deeper
 * tone and an accent from another colour, one of six layouts turned one of
 * four ways, all picked by the id.
 */
export function figureFor(id: string) {
  const h = mixed(id)
  const i = h % FIGURES.length
  const [bg, fg] = FIGURES[i]
  const accent = FIGURES[(i + 1 + ((h >>> 3) % (FIGURES.length - 1))) % FIGURES.length][1]
  return { bg, fg, accent, layout: (h >>> 7) % 6, turn: ((h >>> 11) % 4) * 90 }
}

/**
 * A community's colour (ADR 0055, 0072): two shades for its mark's four
 * shapes, its lobby, its room's table. The owner picks one by name (the
 * server knows the names only); without one, its id picks.
 */
export const COMMUNITY_COLORS = {
  blossom: ['#ffc5e1', '#7c5cff'],
  lilac: ['#b9a8ff', '#ffd36e'],
  mint: ['#9ee0d2', '#ff8fb1'],
  sun: ['#ffd36e', '#7c5cff'],
  sky: ['#a7c7f2', '#ffb38a'],
  rose: ['#f7a6c0', '#5fc7b3'],
  sage: ['#c4f2d5', '#9b87ff'],
  peach: ['#ffb38a', '#7fa6e8'],
} as const satisfies Record<string, readonly [string, string]>
export type CommunityColor = keyof typeof COMMUNITY_COLORS
const NAMES = Object.keys(COMMUNITY_COLORS) as CommunityColor[]

/** The colour a community shows: its chosen one, else the one its id picks. */
export function communityColor(id: string, chosen?: string | null): CommunityColor {
  if (chosen && chosen in COMMUNITY_COLORS) return chosen as CommunityColor
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return NAMES[Math.abs(hash) % NAMES.length]
}

export const markColors = (id: string, chosen?: string | null): readonly [string, string] =>
  COMMUNITY_COLORS[communityColor(id, chosen)]

/** A community's two colours as CSS variables, for the parts drawn in them. */
export function communityVars(id: string, chosen?: string | null) {
  const [a, b] = markColors(id, chosen)
  return { '--community-a': a, '--community-b': b } as Record<string, string>
}

/**
 * The pattern band in some people's own colours (ADR 0093), as CSS variables:
 * four people give one colour each; fewer give two each (their picture's
 * ground and accent). With nobody, the theme's colours stay.
 */
export function patternColours(ids: string[]): Record<string, string> | undefined {
  if (ids.length === 0) return undefined
  const figures = ids.slice(0, 4).map(figureFor)
  const colours =
    figures.length === 4 ? figures.map((f) => f.bg) : figures.flatMap((f) => [f.bg, f.accent])
  return Object.fromEntries(
    [0, 1, 2, 3].map((i) => [`--pattern-${i + 1}`, colours[i % colours.length]]),
  )
}
