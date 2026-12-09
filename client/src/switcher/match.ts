// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Forgiving matching for the quick switcher (ADR 0051): the letters typed
 * must appear in order, not side by side ("gnrl" finds "general"). Case and
 * Turkish letters do not matter ("hafta" finds "Hafta sonu", "sk" finds
 * "Şükrü"). Names that start with the words typed come first.
 */

/** One character, folded: lower case, without accents (İ, ı → i; ş → s). */
function foldChar(c: string) {
  if (c === 'ı') return 'i'
  const plain = c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  return plain.length === 1 ? plain : c.toLowerCase().charAt(0)
}

/** Folds a text, one character for each of the original's (indexes stay). */
export const fold = (text: string) => Array.from(text, foldChar).join('')

export type Match = {
  /** Higher is better. */
  score: number
  /** Indexes of the matched characters (code points) in the text, to highlight. */
  hits: number[]
}

const range = (from: number, length: number) => Array.from({ length }, (_, i) => from + i)

/** Where `part` starts in `whole` (both split in code points), or -1. */
function find(whole: string[], part: string[]) {
  outer: for (let i = 0; i + part.length <= whole.length; i++) {
    for (let j = 0; j < part.length; j++) if (whole[i + j] !== part[j]) continue outer
    return i
  }
  return -1
}

/** Whether `query` matches `text`, and how well; `null` if not. */
export function match(query: string, text: string): Match | null {
  const q = Array.from(fold(query.trim()))
  const t = Array.from(fold(text))
  if (q.length === 0) return { score: 0, hits: [] }
  const wordStart = t.map((_, i) => i === 0 || !/[\p{L}\p{N}]/u.test(t[i - 1]))

  const at = find(t, q)
  if (at === 0) return { score: 1000 - t.length, hits: range(0, q.length) }
  if (at > 0)
    return { score: (wordStart[at] ? 800 : 600) - at - t.length, hits: range(at, q.length) }

  // Letters in order, preferring the start of words.
  const hits: number[] = []
  let score = 0
  let next = 0
  for (const letter of q) {
    if (letter === ' ') continue
    let found = -1
    for (let i = next; i < t.length; i++) {
      if (t[i] !== letter) continue
      if (found < 0) found = i
      if (wordStart[i] || i === next) {
        found = i
        break
      }
    }
    if (found < 0) return null
    const last = hits[hits.length - 1]
    score += 10 + (wordStart[found] ? 15 : 0)
    if (last !== undefined) score += found === last + 1 ? 5 : -Math.min(10, found - last)
    hits.push(found)
    next = found + 1
  }
  return { score: Math.min(599, 300 + score - t.length), hits }
}
