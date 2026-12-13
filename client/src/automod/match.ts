// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The word filter's matching (ADR 0053), apart from its sealing so screens
 * can use it without the keys. An entry is a word or a phrase, matched as
 * whole words, whatever the case or accents ("Şey" matches "sey"). A `*` at
 * its start or end matches the rest of a word: `spam*` also catches
 * "spammer".
 */
import { t } from '../i18n'
import { fold } from '../search/terms'

export const MAX_WORDS = 300
export const MAX_WORD_LENGTH = 60

/** Folded for matching: lower case, Turkish letters and other accents dropped. */
export const normal = (text: string) => fold(text).normalize('NFKD').replace(/\p{M}/gu, '')

/** A moderator's list as typed (one per line, or separated by commas): cleaned. */
export function parseWords(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n,]/)) {
    const word = raw.trim().replace(/\s+/g, ' ')
    const key = normal(word)
    if (!key.replace(/\*/g, '').trim() || seen.has(key)) continue
    seen.add(key)
    out.push(word.slice(0, MAX_WORD_LENGTH))
  }
  return out.slice(0, MAX_WORDS)
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const LETTER = '[\\p{L}\\p{N}]'

/** What the sender sees when the word filter keeps a message back. */
export const notAllowed = (word: string) =>
  t('automod.notAllowed', { word: word.replace(/\*/g, '') })

/** The listed entry a text has, or null. */
export type Match = (text: string) => string | null

export function compileFilter(words: string[]): Match {
  const tests = words.flatMap((word) => {
    const w = normal(word).trim()
    const starts = w.startsWith('*')
    const ends = w.endsWith('*')
    const core = w.replace(/^\*+|\*+$/g, '').trim()
    if (!core) return []
    const body = core.split(/\s+/).map(escape).join('\\s+')
    const re = new RegExp(
      `${starts ? '' : `(?<!${LETTER})`}${body}${ends ? '' : `(?!${LETTER})`}`,
      'u',
    )
    return [{ word, re }]
  })
  return (text) => {
    if (tests.length === 0 || !text) return null
    const t = normal(text)
    return tests.find(({ re }) => re.test(t))?.word ?? null
  }
}
