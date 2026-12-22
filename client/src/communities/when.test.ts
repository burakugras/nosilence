// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { when, whenAhead } from './when'

describe('times near now (ADR 0105)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 11, 29))
  })
  afterEach(() => vi.useRealTimers())

  const at = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m).toISOString()

  it('a time ahead says today or tomorrow, later ones their date', () => {
    expect(whenAhead(at(22, 11, 39))).toBe('today 11:39')
    expect(whenAhead(at(23, 9, 0))).toBe('tomorrow 09:00')
    expect(whenAhead(at(29, 9, 0))).toBe('29 Dec 2026, 09:00')
  })

  it('a time past says today or yesterday', () => {
    expect(when(at(22, 11, 0))).toBe('Today 11:00')
    expect(when(at(21, 20, 14))).toBe('Yesterday 20:14')
    expect(when(at(1, 8, 0))).toBe('1 Dec 2026, 08:00')
  })
})
