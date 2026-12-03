// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { withTone } from './emojiList'
import { getSkinTone, setSkinTone } from './skinTone'

describe('skin tone', () => {
  it('is kept on the device', () => {
    setSkinTone(4)
    expect(getSkinTone()).toBe(4)
    expect(localStorage.getItem('nosilence.skinTone')).toBe('4')
    setSkinTone(0)
  })

  it('applies only to emoji that take a tone', () => {
    const hand: [string, string, string[]] = ['👍', 'thumbs up', ['👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿']]
    expect(withTone(hand, 0)).toBe('👍')
    expect(withTone(hand, 5)).toBe('👍🏿')
    expect(withTone(['😀', 'grinning face'], 5)).toBe('😀')
  })
})
