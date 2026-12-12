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

// A community's mark (ADR 0055): two colours for its four shapes.
const PAIRS: [string, string][] = [
  ['#ffc5e1', '#7c5cff'],
  ['#b9a8ff', '#ffd36e'],
  ['#9ee0d2', '#ff8fb1'],
  ['#ffd36e', '#7c5cff'],
  ['#a7c7f2', '#ffb38a'],
  ['#f7a6c0', '#5fc7b3'],
  ['#c4f2d5', '#9b87ff'],
  ['#ffb38a', '#7fa6e8'],
]

export function markColors(id: string) {
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return PAIRS[Math.abs(hash) % PAIRS.length]
}
