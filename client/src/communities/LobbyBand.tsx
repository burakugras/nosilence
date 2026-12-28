// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The band over a lobby (ADR 0177): rows of circles in the community's
 * colours, edge to edge, and whoever is in a voice room takes one of them.
 * With people in it the other circles step back; with nobody it is the calm
 * pattern, one circle breathing. Who is speaking is known only in one's own
 * call (it never leaves the LiveKit room), so only there a circle grows.
 *
 * For the eye and the mouse: the rooms below say the same in words.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { OnlineMember } from '../gateway/types'
import { Link } from '../components/Link'
import { Avatar } from '../ui/Avatar'
import { PATTERN_FILLS, type PatternFill } from '../ui/patternFills'
import { CIRCLE, freeSeats, ROWS, seated, type BandRoom } from './bandSeats'

/** Past the widest window. */
const COLUMNS = 48
const ORDER: PatternFill[] = ['p4', 'p2', 'd2', 'p1', 'p3', 'p2', 'd1', 'p4', 'p1', 'p3']
/** The one that breathes: in the lower row, beside the name. */
const BREATHES = { row: 2, column: 4 }

const DOTS = (() => {
  const r = CIRCLE / 2
  const byFill = new Map<PatternFill, string>()
  ROWS.forEach(({ top, shift }, row) => {
    for (let column = 0; column < COLUMNS; column++) {
      const breathes = row === BREATHES.row && column === BREATHES.column
      const fill = breathes
        ? 'live'
        : row === 0
          ? column % 2
            ? 'd1'
            : 'd2'
          : ORDER[(column + row * 3) % ORDER.length]
      const x = column * CIRCLE + shift
      const d = `M${x} ${top + r}a${r} ${r} 0 1 0 ${CIRCLE} 0a${r} ${r} 0 1 0 ${-CIRCLE} 0z`
      byFill.set(fill, (byFill.get(fill) ?? '') + d)
    }
  })
  return [...byFill]
})()

export function LobbyBand({
  communityId,
  rooms,
  speaking,
  children,
}: {
  communityId: string
  rooms: BandRoom<OnlineMember>[]
  /** Who is speaking in the user's own call. */
  speaking: string[]
  /** The community's name, over the band. */
  children: ReactNode
}) {
  const band = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, right: 0, bottom: 0 })
  useLayoutEffect(() => {
    const el = band.current
    const name = el?.querySelector<HTMLElement>('.lobby-name')
    if (!el || !name) return
    const measure = () =>
      setSize((had) => {
        const now = {
          width: el.clientWidth,
          right: name.offsetLeft + name.offsetWidth,
          bottom: name.offsetTop + name.offsetHeight,
        }
        const same = had.width === now.width && had.right === now.right && had.bottom === now.bottom
        return same ? had : now
      })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(name)
    return () => watch.disconnect()
  }, [])
  const seats = useMemo(() => freeSeats(size.width, size), [size])
  const { people, more } = seated(rooms, seats)

  return (
    <div ref={band} className={people.length > 0 || more ? 'lobby-dots live' : 'lobby-dots'}>
      <svg width={COLUMNS * CIRCLE} height="100%" aria-hidden="true">
        {DOTS.map(([fill, d]) => (
          <path
            key={fill}
            d={d}
            style={{ fill: PATTERN_FILLS[fill] }}
            className={fill === 'live' ? 'breathing' : undefined}
          />
        ))}
      </svg>
      <div aria-hidden="true">
        {people.map(({ person: p, room, seat }) => (
          <Link
            key={p.id}
            to={`/c/${communityId}/${room.id}`}
            tabIndex={-1}
            className={speaking.includes(p.id) ? 'lobby-seat speaking' : 'lobby-seat'}
            style={seat}
          >
            <Avatar id={p.id} name={p.display_name} avatar={p.avatar} />
            <span className="lobby-seat-words">
              <strong>{p.display_name}</strong>
              <span>{room.name}</span>
            </span>
          </Link>
        ))}
        {more && (
          <span className="lobby-seat more" style={more.seat}>
            +{more.count}
          </span>
        )}
      </div>
      {children}
    </div>
  )
}
