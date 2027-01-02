// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every emoji the server accepts (Unicode 12.0, ADR 0017), by group, generated
 * by tools/emoji/generate.mjs. An entry is `[emoji, name]`, or `[emoji, name,
 * [five skin tone variants]]` for one that takes a tone (ADR 0038).
 */
import { useEffect, useState } from 'react'
import { loadCode } from '../loadCode'

export type EmojiEntry = [string, string] | [string, string, string[]]
export type EmojiGroup = { name: string; emoji: EmojiEntry[] }

// The list (~67 KB) loads the first time a picker or a suggestion needs it.
let groupsPromise: Promise<EmojiGroup[]> | undefined
export function loadEmoji(): Promise<EmojiGroup[]> {
  groupsPromise ??= loadCode(() => import('./emojiData.json')).then(
    (m) => m.default.groups as EmojiGroup[],
  )
  // Not kept: the next to need them asks anew (ADR 0216).
  groupsPromise.catch(() => (groupsPromise = undefined))
  return groupsPromise
}

/** The groups once loaded; loading starts when `wanted` first becomes true. */
export function useEmojiGroups(wanted: boolean) {
  const [groups, setGroups] = useState<EmojiGroup[]>()
  useEffect(() => {
    if (!wanted || groups) return
    let live = true
    loadEmoji().then(
      (g) => live && setGroups(g),
      // No suggestions; the next one typed asks again.
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [wanted, groups])
  return groups
}

/** The emoji in the user's skin tone (0: as it is). */
export const withTone = (entry: EmojiEntry, tone: number) =>
  tone > 0 && entry[2] ? entry[2][tone - 1] : entry[0]

/** `:grinning_face:` for "grinning face": what one types to find it. */
export const shortcode = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

/**
 * How well a name answers a search (ADR 0119), lower first: 0 the name
 * itself, 1 a name that starts with it, 2 a later word that does; -1 not at
 * all, the middle of a word included ("cat" is not in "multiplication").
 * Words split on anything not a letter or digit, so "thumbs up",
 * "thumbs_up" and "flag: Turkey" read alike.
 */
export function emojiRank(name: string, query: string) {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
  const q = words(query).join(' ')
  if (!q) return -1
  const w = words(name)
  const joined = w.join(' ')
  if (joined === q) return 0
  if (joined.startsWith(q)) return 1
  for (let i = 1; i < w.length; i++) if (w.slice(i).join(' ').startsWith(q)) return 2
  return -1
}
