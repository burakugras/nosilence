// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Emoji suggestions while typing (ADR 0038): ":gri" before the caret offers
 * 😀 grinning face and the community's own :grin_cat:. Picking one puts the
 * emoji itself (in the user's skin tone), or `:name:` for a community emoji.
 */
import type { CustomEmoji } from './customEmoji'
import { shortcode, withTone, type EmojiGroup } from '../ui/emojiList'

// ":word" right before the caret, after a space or at the start; two letters at least.
const TYPING = /(^|\s):([a-z0-9_+-]{2,32})$/i

/** The :word being typed before `caret`, as `{ start, query }`, or null. */
export function typingEmoji(text: string, caret: number) {
  const match = TYPING.exec(text.slice(0, caret))
  if (!match) return null
  return { start: caret - match[2].length - 1, query: match[2].toLowerCase() }
}

export type EmojiSuggestion = {
  key: string
  /** What replaces the :word. */
  insert: string
  label: string
  glyph: string | CustomEmoji
}

/** The community's emoji first, then names that start with the word, then the rest. */
export function emojiSuggestions(
  query: string,
  groups: EmojiGroup[],
  custom: CustomEmoji[],
  tone: number,
  limit = 8,
): EmojiSuggestion[] {
  const q = query.replace(/[\s-]+/g, '_')
  const own = custom
    .filter((e) => e.name.includes(q))
    .sort((a, b) => Number(!a.name.startsWith(q)) - Number(!b.name.startsWith(q)))
    .map((e) => ({ key: e.id, insert: `:${e.name}:`, label: `:${e.name}:`, glyph: e }))
  const ranked: { rank: number; s: EmojiSuggestion }[] = []
  for (const g of groups)
    for (const entry of g.emoji) {
      const code = shortcode(entry[1])
      const rank = code.startsWith(q)
        ? 0
        : code.split('_').some((w) => w.startsWith(q))
          ? 1
          : code.includes(q)
            ? 2
            : -1
      if (rank < 0) continue
      const emoji = withTone(entry, tone)
      ranked.push({ rank, s: { key: entry[0], insert: emoji, label: `:${code}:`, glyph: emoji } })
    }
  ranked.sort((a, b) => a.rank - b.rank)
  return [...own, ...ranked.map((r) => r.s)].slice(0, limit)
}
