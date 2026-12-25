// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { cameAndWent } from './cameAndWent'

describe('who came and went (ADR 0141)', () => {
  it('leaves out a part that is nought', () => {
    expect(cameAndWent(2, 1)).toBe('+2 joined, −1 left')
    expect(cameAndWent(1, 0)).toBe('+1 joined')
    expect(cameAndWent(0, 3)).toBe('−3 left')
    expect(cameAndWent(0, 0)).toBe('Nobody came or went')
  })
})
