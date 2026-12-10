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

export function figureFor(id: string) {
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const [bg, fg] = FIGURES[Math.abs(hash) % FIGURES.length]
  return { bg, fg }
}
