// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { streamSounds, type StreamPresence } from './streamSounds'

const p = (id: string, sharing = false, watching: string | null = null): StreamPresence => ({
  id,
  sharing,
  watching,
})

describe('stream sounds (ADR 0026)', () => {
  it('a stream starting or ending sounds for everyone in the call', () => {
    expect(streamSounds([p('a'), p('me')], [p('a', true), p('me')], 'me')).toEqual(['streamStart'])
    expect(streamSounds([p('a', true), p('me')], [p('a'), p('me')], 'me')).toEqual(['streamStop'])
    expect(streamSounds([p('me')], [p('me', true)], 'me')).toEqual(['streamStart'])
  })

  it('the sharer hears someone start watching, not the others', () => {
    const before = [p('me', true), p('a'), p('b')]
    expect(streamSounds(before, [p('me', true), p('a', false, 'me'), p('b')], 'me')).toEqual([
      'viewer',
    ])
    expect(streamSounds(before, [p('me', true), p('a', false, 'me'), p('b')], 'b')).toEqual([])
    // Already watching: no sound again.
    const watching = [p('me', true), p('a', false, 'me')]
    expect(streamSounds(watching, watching, 'me')).toEqual([])
  })

  it('nothing for someone joining or leaving without a stream', () => {
    expect(streamSounds([p('me')], [p('me'), p('a')], 'me')).toEqual([])
  })
})
