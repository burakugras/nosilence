// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import type { CustomEmoji } from './customEmoji'
import { emojiSuggestions, typingEmoji } from './emojiSuggest'
import type { EmojiGroup } from '../ui/emojiList'

const groups: EmojiGroup[] = [
  {
    name: 'Smileys & Emotion',
    emoji: [
      ['😀', 'grinning face'],
      ['😺', 'grinning cat'],
      ['😹', 'cat with tears of joy'],
      ['👨‍🚒', 'man firefighter'],
      ['🔥', 'fire'],
      ['✖️', 'multiplication'],
      ['🧯', 'fire extinguisher'],
    ],
  },
  {
    name: 'People & Body',
    emoji: [['👋', 'waving hand', ['👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿']]],
  },
]
const file = { id: 'x', name: 'x.png', type: 'image/png', size: 1, key: 'k', iv: 'i' }
const custom: CustomEmoji[] = [
  { id: 'a', name: 'big_cat', file },
  { id: 'b', name: 'catjam', file },
]

describe('typingEmoji', () => {
  it('finds :word before the caret', () => {
    expect(typingEmoji('hello :gri', 10)).toEqual({ start: 6, query: 'gri' })
    expect(typingEmoji(':Wav', 4)).toEqual({ start: 0, query: 'wav' })
  })

  it('needs two letters and a space or the start before the colon', () => {
    expect(typingEmoji('hello :g', 8)).toBeNull()
    expect(typingEmoji('10:30', 5)).toBeNull()
    expect(typingEmoji(':done: ', 7)).toBeNull()
  })
})

describe('emojiSuggestions', () => {
  it('puts the community emoji first, then names that start with the word', () => {
    const found = emojiSuggestions('cat', groups, custom, 0)
    expect(found.map((s) => s.label)).toEqual([
      ':catjam:',
      ':big_cat:',
      ':cat_with_tears_of_joy:',
      ':grinning_cat:',
    ])
    expect(found[0].insert).toBe(':catjam:')
    expect(found[2].insert).toBe('😹')
  })

  it('uses the skin tone for emoji that take one', () => {
    const [wave] = emojiSuggestions('wav', groups, [], 3)
    expect(wave.insert).toBe('👋🏽')
    expect(emojiSuggestions('grinning_f', groups, [], 3)[0].insert).toBe('😀')
  })

  it('keeps to the limit', () => {
    expect(emojiSuggestions('ca', groups, custom, 0, 2)).toHaveLength(2)
  })

  it('puts the name itself first and leaves out the middle of a word (ADR 0119)', () => {
    expect(emojiSuggestions('fire', groups, [], 0).map((s) => s.insert)).toEqual(['🔥', '🧯', '👨‍🚒'])
    expect(emojiSuggestions('cat', groups, [], 0).map((s) => s.insert)).not.toContain('✖️')
  })
})
