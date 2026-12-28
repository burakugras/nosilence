// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { communityVars, markColors } from './colors'

describe('communityVars', () => {
  it("gives the community's two colours as variables", () => {
    const [a, b] = markColors('c1', 'sun')
    expect(communityVars('c1', 'sun')).toEqual({ '--community-a': a, '--community-b': b })
  })
})
