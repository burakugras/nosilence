// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from 'vitest'
import { suggestions, typingMention } from '../communities/mentions'
import { withoutTowers } from '../keys/inside'
import { fold, highlight, searchTerms } from './terms'

test('a word is the same word however its letters are written', () => {
  expect(fold('Café')).toBe('cafe')
  expect(fold('Cafe\u0301')).toBe('cafe')
  expect(fold('MÄDCHEN')).toBe('madchen')
  expect(fold('Ёлка')).toBe('елка')
  expect(fold('İPEK ışık')).toBe('ipek isik')
  // Korean syllables come out whole.
  expect(fold('한국어')).toBe('한국어')
  expect(searchTerms('cafe\u0301 Ёлка')).toEqual(['cafe', 'елка'])
})

test('a found word is marked with its accents', () => {
  expect(highlight('Im Café', ['caf'])).toEqual([
    { text: 'Im', mark: false },
    { text: ' ', mark: false },
    { text: 'Café', mark: true },
  ])
})

test('people are found by a name in any alphabet', () => {
  const people = [
    { id: '1', username: 'ipk', display_name: 'İpek' },
    { id: '2', username: 'sk', display_name: 'Şükrü' },
    { id: '3', username: 'ann', display_name: 'Анна' },
  ]
  const found = (text: string) => {
    const typing = typingMention(text, text.length)
    return typing && suggestions(people, typing.query, false).map((s) => s.insert)
  }
  expect(found('hi @İp')).toEqual(['ipk'])
  expect(found('hi @ip')).toEqual(['ipk'])
  expect(found('@şü')).toEqual(['sk'])
  expect(found('@Ан')).toEqual(['ann'])
  expect(found('mail@ip')).toBeNull()
})

test('marks piled on a letter are taken off, real words stay', () => {
  expect(withoutTowers('a' + '\u0301'.repeat(300))).toBe('a' + '\u0301'.repeat(4))
  for (const word of ['Tiếng Việt', 'שָׁלוֹם', 'ที่นี่', 'नमस्ते', '❤️'])
    expect(withoutTowers(word)).toBe(word)
})
