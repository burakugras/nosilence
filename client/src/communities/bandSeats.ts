// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where people sit in a lobby's band (ADR 0177): the band is rows of circles
 * of one size, and each person in voice takes one that is in full sight and
 * not behind the community's name.
 */

/** A circle's size, and the band's height (styles/lobby.css, .lobby-band). */
export const CIRCLE = 88
/** The rows' tops; every other row starts half a circle further left. */
export const ROWS = [
  { top: -62, shift: 0 },
  { top: 26, shift: -CIRCLE / 2 },
  { top: 114, shift: 0 },
]
/** Room kept from the band's sides. */
const EDGE = 12

export type Seat = { left: number; top: number }

/** The free circles, row by row; the top row is cut by the band's edge. */
export function freeSeats(width: number, name: { right: number; bottom: number }): Seat[] {
  return ROWS.slice(1).flatMap(({ top, shift }) => {
    const seats: Seat[] = []
    for (let left = shift; left + CIRCLE <= width - EDGE; left += CIRCLE) {
      // A touch at the name's lower edge hides nothing.
      const behind = top < name.bottom - EDGE && left < name.right + EDGE / 2
      if (left >= EDGE && !behind) seats.push({ left, top })
    }
    return seats
  })
}

export type BandRoom<P> = { id: string; name: string; people: P[] }

export type Seated<P> = {
  people: { person: P; room: BandRoom<P>; seat: Seat }[]
  /** Those there was no circle for, on the last one. */
  more?: { count: number; seat: Seat }
}

/**
 * Seats the rooms' people next to each other, with an empty circle between
 * two rooms while there is room for it.
 */
export function seated<P>(rooms: BandRoom<P>[], seats: Seat[]): Seated<P> {
  const talking = rooms.filter((r) => r.people.length > 0)
  const all = talking.reduce((n, r) => n + r.people.length, 0)
  const gap = all + talking.length - 1 <= seats.length ? 1 : 0
  const fits = all <= seats.length ? all : seats.length - 1
  if (seats.length === 0) return { people: [] }
  const people: Seated<P>['people'] = []
  talking.forEach((room, i) => {
    for (const person of room.people)
      if (people.length < fits)
        people.push({ person, room, seat: seats[people.length + (gap ? i : 0)] })
  })
  return {
    people,
    more: all > fits ? { count: all - fits, seat: seats[seats.length - 1] } : undefined,
  }
}
