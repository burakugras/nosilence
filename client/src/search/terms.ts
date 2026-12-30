// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The words of a search, read as the server reads them (server/lib/nosilence/
 * search.ex): Turkish letters folded, `from:` and `in:` set aside. Used to
 * mark the words found in each result.
 */

const FOLD: Record<string, string> = {
  İ: 'i',
  I: 'i',
  ı: 'i',
  Ç: 'c',
  ç: 'c',
  Ğ: 'g',
  ğ: 'g',
  Ö: 'o',
  ö: 'o',
  Ş: 's',
  ş: 's',
  Ü: 'u',
  ü: 'u',
  Â: 'a',
  â: 'a',
  Î: 'i',
  î: 'i',
  Û: 'u',
  û: 'u',
}

/**
 * Lower case, without the marks on letters (ADR 0196): "Café" and "cafe" are
 * one word, and so are the two ways to write "é" (one character, or a letter
 * and its mark, as copied from a Mac). Put together again at the end, for
 * Korean syllables come apart too.
 */
export const fold = (text: string) =>
  text
    .replace(/[İIıÇçĞğÖöŞşÜüÂâÎîÛû]/g, (c) => FOLD[c])
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')

const FILTER = /(^|\s)(from|in):\s*[@#]?[\p{L}\p{N}_.-]+/gu

/** The searched words (at most eight), folded. */
export function searchTerms(query: string): string[] {
  const words = fold(query.replace(FILTER, ' '))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  return [...new Set(words)].slice(0, 8)
}

/** The text in pieces; a word starting with a searched word is marked. */
export function highlight(text: string, terms: string[]): { text: string; mark: boolean }[] {
  return text
    .split(/([\p{L}\p{N}]+)/u)
    .filter((piece) => piece !== '')
    .map((piece) => ({
      text: piece,
      mark: /^[\p{L}\p{N}]/u.test(piece) && terms.some((t) => fold(piece).startsWith(t)),
    }))
}
