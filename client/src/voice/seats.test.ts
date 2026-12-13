// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { seat } from './seats'

describe('seats around the table (ADR 0083)', () => {
  it('the first is at the bottom middle, the rest go round evenly', () => {
    expect(seat(0, 6)).toEqual({ left: '50%', top: '86%' })
    // Opposite the first: the top middle, still on the floor below the wall.
    const top = seat(3, 6)
    expect(parseFloat(top.left)).toBeCloseTo(50)
    expect(parseFloat(top.top)).toBeCloseTo(34)
  })
})
