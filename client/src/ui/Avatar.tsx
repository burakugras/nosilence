// SPDX-License-Identifier: AGPL-3.0-only
import { useId, type ReactNode } from 'react'
import type { Status } from '../presence/status'
import { useAvatarSrc, type PictureOf } from './avatars'
import { figureFor } from './colors'
import { useLook } from './looks'

/**
 * The person's profile picture (ADR 0017), or a flat pattern of shapes made
 * from their id (ADR 0068); with a status dot if `status` is given. Decorative: the
 * name next to it says who it is.
 */
export function Avatar({
  id,
  name: _name,
  size,
  avatar,
  status,
  of,
}: {
  id: string
  name: string
  size?: 'small' | 'large'
  /** Picture version, or null/undefined for none. */
  avatar?: number | null
  status?: Status
  /** A webhook's picture (ADR 0123) rather than a person's. */
  of?: PictureOf
}) {
  const src = useAvatarSrc(id, avatar, of)
  const look = useLook(id)
  return (
    <span
      className={size ? `avatar ${size}` : 'avatar'}
      style={src ? undefined : { background: figureFor(id, look).bg }}
      aria-hidden="true"
    >
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <FigureArt id={id} className="avatar-figure" />
      )}
      {status && <span className={`presence ${status}`} />}
    </span>
  )
}

/** The shapes of a person's generated picture (ADR 0068), in an avatar. */
export function FigureArt({
  id,
  look,
  className,
}: {
  id: string
  /** Drawn as if this were chosen (ADR 0160); else as it is. */
  look?: string
  className?: string
}) {
  const chosen = useLook(id)
  const figure = figureFor(id, look ?? chosen)
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <g transform={`rotate(${figure.turn} 18 18)`}>{LAYOUTS[figure.layout](figure)}</g>
    </svg>
  )
}

/**
 * A person's colours as a band (ADR 0068): their picture's shapes in round
 * tiles, turning a quarter more on each, across a profile card's top.
 */
export function FigureBand({ id, className }: { id: string; className?: string }) {
  const figure = figureFor(id, useLook(id))
  // Two rows, the lower one shifted half a tile, like stacked coins. Four
  // turns make one repeat, so the band is full at any width (ADR 0176).
  const tiles = [
    { x: 0, y: 0, turn: 0 },
    { x: 36, y: 0, turn: 180 },
    { x: -18, y: 36, turn: 90 },
    { x: 18, y: 36, turn: 270 },
    { x: 54, y: 36, turn: 90 },
  ]
  // Its own names: a second band of the same person may be on the page.
  const key = useId().replace(/\W/g, '')
  return (
    <svg className={className} style={{ background: figure.bg }} aria-hidden="true">
      <defs>
        <clipPath id={`coin-${key}`}>
          <circle cx="18" cy="18" r="16" />
        </clipPath>
        <pattern id={`band-${key}`} width="72" height="72" patternUnits="userSpaceOnUse">
          {tiles.map(({ x, y, turn }) => (
            <g key={x} transform={`translate(${x} ${y})`} clipPath={`url(#coin-${key})`}>
              <circle cx="18" cy="18" r="16" fill="#fff" fillOpacity="0.35" />
              <g transform={`rotate(${figure.turn + turn} 18 18)`}>
                {LAYOUTS[figure.layout](figure)}
              </g>
            </g>
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="72" fill={`url(#band-${key})`} />
    </svg>
  )
}

type Figure = { fg: string; accent: string }

// Six flat compositions in a 36-unit square, cut round by the avatar.
const LAYOUTS: ((f: Figure) => ReactNode)[] = [
  // A sun over a hill.
  ({ fg, accent }) => (
    <>
      <circle cx="12" cy="12" r="6" fill={accent} />
      <ellipse cx="22" cy="36" rx="22" ry="14" fill={fg} />
    </>
  ),
  // Split corner to corner, with a dot on the seam.
  ({ fg, accent }) => (
    <>
      <path d="M0 36 36 0v36z" fill={fg} />
      <circle cx="18" cy="18" r="6.5" fill={accent} />
    </>
  ),
  // Two quarter circles from opposite corners.
  ({ fg, accent }) => (
    <>
      <path d="M0 0h22A22 22 0 0 1 0 22z" fill={fg} />
      <path d="M36 36H20a16 16 0 0 1 16-16z" fill={accent} />
    </>
  ),
  // Bands across.
  ({ fg, accent }) => (
    <>
      <path d="M-4 14 14-4h9L-4 23z" fill={accent} />
      <path d="M-4 32 32-4h9L-4 41z" fill={fg} />
      <path d="M14 40 40 14v9L23 40z" fill={accent} />
    </>
  ),
  // A big ring and a small dot.
  ({ fg, accent }) => (
    <>
      <circle cx="21" cy="21" r="11" fill="none" stroke={fg} strokeWidth="7" />
      <circle cx="9" cy="9" r="3.5" fill={accent} />
    </>
  ),
  // A half moon over a bar.
  ({ fg, accent }) => (
    <>
      <path d="M6 20a12 12 0 0 1 24 0z" fill={fg} />
      <rect x="6" y="24" width="24" height="5" rx="2.5" fill={accent} />
    </>
  ),
]
