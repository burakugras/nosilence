// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { CIRCLE, freeSeats, seated } from './bandSeats'

const name = { right: 258, bottom: 116 }
const room = (id: string, ...people: string[]) => ({ id, name: id, people })

describe('the seats in a lobby’s band', () => {
  it('are whole circles, none behind the name', () => {
    const seats = freeSeats(926, name)
    expect(seats.length).toBeGreaterThan(10)
    for (const { left, top } of seats) {
      expect(left).toBeGreaterThanOrEqual(12)
      expect(left + CIRCLE).toBeLessThanOrEqual(926 - 12)
      if (top < 100) expect(left).toBeGreaterThan(name.right)
    }
  })

  it('leave the lower row on a phone, unless the name reaches into it', () => {
    expect(freeSeats(375, name).filter((s) => s.top > 100)).toHaveLength(3)
    // Only what is beside a taller name stays free.
    expect(freeSeats(375, { right: 330, bottom: 150 })).toEqual([])
  })

  it('keep a room together, with a circle between two rooms', () => {
    const seats = freeSeats(926, name)
    const { people, more } = seated([room('a', '1', '2'), room('empty'), room('b', '3')], seats)
    expect(people.map((p) => [p.person, p.room.id, seats.indexOf(p.seat)])).toEqual([
      ['1', 'a', 0],
      ['2', 'a', 1],
      ['3', 'b', 3],
    ])
    expect(more).toBeUndefined()
  })

  it('close the gaps, then count the rest, when there are not enough', () => {
    const seats = freeSeats(926, name).slice(0, 3)
    const full = seated([room('a', '1', '2'), room('b', '3')], seats)
    expect(full.people).toHaveLength(3)
    expect(full.more).toBeUndefined()
    const over = seated([room('a', '1', '2', '3'), room('b', '4', '5')], seats)
    expect(over.people.map((p) => p.person)).toEqual(['1', '2'])
    expect(over.more).toEqual({ count: 3, seat: seats[2] })
    expect(seated([room('a', '1')], []).people).toEqual([])
  })
})
