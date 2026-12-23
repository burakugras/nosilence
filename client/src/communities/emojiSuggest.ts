// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Emoji suggestions while typing (ADR 0038): ":gri" before the caret offers
 * 😀 grinning face and the community's own :grin_cat:. Picking one puts the
 * emoji itself (in the user's skin tone), or `:name:` for a community emoji.
 */
import type { CustomEmoji } from './customEmoji'
import { emojiRank, shortcode, withTone, type EmojiGroup } from '../ui/emojiList'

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

/**
 * The community's emoji first, then the rest; each by how well its name
 * answers the word (`emojiRank`, ADR 0119): the name itself, then names that
 * start with it, then a later word that does. The middle of a word does not.
 */
export function emojiSuggestions(
  query: string,
  groups: EmojiGroup[],
  custom: CustomEmoji[],
  tone: number,
  limit = 8,
): EmojiSuggestion[] {
  const own = ranked(custom, (e) => e.name).map((e) => ({
    key: e.id,
    insert: `:${e.name}:`,
    label: `:${e.name}:`,
    glyph: e,
  }))
  const unicode = ranked(
    groups.flatMap((g) => g.emoji),
    (entry) => entry[1],
  ).map((entry) => {
    const emoji = withTone(entry, tone)
    return { key: entry[0], insert: emoji, label: `:${shortcode(entry[1])}:`, glyph: emoji }
  })
  return [...own, ...unicode].slice(0, limit)

  function ranked<T>(list: T[], name: (x: T) => string) {
    return list
      .map((x) => ({ x, rank: emojiRank(name(x), query) }))
      .filter((r) => r.rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map((r) => r.x)
  }
}
