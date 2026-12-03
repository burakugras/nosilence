// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every emoji the server accepts (Unicode 12.0, ADR 0017), by group, generated
 * by tools/emoji/generate.mjs. An entry is `[emoji, name]`, or `[emoji, name,
 * [five skin tone variants]]` for one that takes a tone (ADR 0038).
 */
import { useEffect, useState } from 'react'

export type EmojiEntry = [string, string] | [string, string, string[]]
export type EmojiGroup = { name: string; emoji: EmojiEntry[] }

// The list (~67 KB) loads the first time a picker or a suggestion needs it.
let groupsPromise: Promise<EmojiGroup[]> | undefined
export const loadEmoji = () =>
  (groupsPromise ??= import('./emojiData.json').then((m) => m.default.groups as EmojiGroup[]))

/** The groups once loaded; loading starts when `wanted` first becomes true. */
export function useEmojiGroups(wanted: boolean) {
  const [groups, setGroups] = useState<EmojiGroup[]>()
  useEffect(() => {
    if (!wanted || groups) return
    let live = true
    void loadEmoji().then((g) => live && setGroups(g))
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
