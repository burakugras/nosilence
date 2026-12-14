// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { communityVars, figureFor, markColors, patternColours } from './colors'

describe('patternColours (ADR 0093)', () => {
  it('leaves the theme colours with nobody', () => {
    expect(patternColours([])).toBeUndefined()
  })

  it('takes one colour from each of four people', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    expect(patternColours(ids)).toEqual({
      '--pattern-1': figureFor('a').bg,
      '--pattern-2': figureFor('b').bg,
      '--pattern-3': figureFor('c').bg,
      '--pattern-4': figureFor('d').bg,
    })
  })

  it('takes two colours from each of fewer people', () => {
    const one = figureFor('a')
    expect(patternColours(['a'])).toEqual({
      '--pattern-1': one.bg,
      '--pattern-2': one.accent,
      '--pattern-3': one.bg,
      '--pattern-4': one.accent,
    })
  })
})

describe('communityVars', () => {
  it("gives the community's two colours as variables", () => {
    const [a, b] = markColors('c1', 'sun')
    expect(communityVars('c1', 'sun')).toEqual({ '--community-a': a, '--community-b': b })
  })
})
