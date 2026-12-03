// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { emojiName, nameProblem, type CustomEmoji } from './customEmoji'
import { customReactionId, reactionOf, toTyped, toWire } from './customEmojiText'

const ID = '0b6f6c3e-1d2a-4f5b-9c8d-7e6f5a4b3c2d'
const OTHER = '1c7a7d4f-2e3b-4a6c-8d9e-8f7a6b5c4d3e'
const file = { id: ID, name: 'x.png', type: 'image/png', size: 1, key: 'k', iv: 'i' }
const parrot: CustomEmoji = { id: ID, name: 'party_parrot', file }
const cat: CustomEmoji = { id: OTHER, name: 'cat', file: { ...file, id: OTHER } }

describe('community emoji names', () => {
  it('makes a name from a file name', () => {
    expect(emojiName('Party Parrot!.png')).toBe('party_parrot')
    expect(emojiName('__x__.gif')).toBe('x')
    expect(emojiName(`${'a'.repeat(40)}.png`)).toHaveLength(32)
  })

  it('says why a name cannot be used', () => {
    expect(nameProblem('ok_name', [parrot])).toBeUndefined()
    expect(nameProblem('a', [])).toMatch(/2-32/)
    expect(nameProblem('Big', [])).toMatch(/2-32/)
    expect(nameProblem('party_parrot', [parrot])).toMatch(/already taken/)
    // Renaming an emoji to its own name is fine.
    expect(nameProblem('party_parrot', [parrot], ID)).toBeUndefined()
  })
})

describe('community emoji in text', () => {
  it('turns :name: into <:name:id> for known emoji only', () => {
    expect(toWire('hi :party_parrot: and :cat: but :dog:', [parrot, cat])).toBe(
      `hi <:party_parrot:${ID}> and <:cat:${OTHER}> but :dog:`,
    )
    expect(toWire(':party_parrot:', [])).toBe(':party_parrot:')
  })

  it('leaves what is already wire form and words around colons alone', () => {
    const wire = `<:party_parrot:${ID}>`
    expect(toWire(wire, [parrot])).toBe(wire)
    expect(toWire('time 10:cat:20', [cat])).toBe('time 10:cat:20')
  })

  it('shows wire form as :name: while editing', () => {
    expect(toTyped(`a <:party_parrot:${ID}> b`)).toBe('a :party_parrot: b')
    expect(toWire(toTyped(`<:cat:${OTHER}>`), [cat])).toBe(`<:cat:${OTHER}>`)
  })

  it('names reactions c:id', () => {
    expect(reactionOf(parrot)).toBe(`c:${ID}`)
    expect(customReactionId(`c:${ID}`)).toBe(ID)
    expect(customReactionId('👍')).toBeUndefined()
  })
})
