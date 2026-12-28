// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The mosaic behind Home's greeting (ADR 0174): square tiles with quarter and
 * half circles, leaves, rings, triangles and dots in the theme's colours. The
 * tiles keep their size: a wide window shows more of them. Decorative; it
 * fills its (positioned) parent.
 */
const TILE = 52
/** Past the widest window, and past a greeting that needs more lines. */
const COLUMNS = 80
const ROWS = 6

const SOFT = 'color-mix(in srgb, var(--accent) 22%, var(--bg-main))'
const STRONG = 'color-mix(in srgb, var(--accent) 42%, var(--bg-main))'
const pattern = (n: number) => `var(--pattern-${n})`
// The soft one comes more often: the eye needs places to rest.
const GROUNDS = [SOFT, pattern(1), SOFT, pattern(4), STRONG, pattern(3), SOFT, pattern(2)]
const SHAPES = [pattern(2), 'var(--accent)', pattern(3), STRONG, pattern(1), pattern(4)]

type Point = (x: number, y: number) => string

/** A quarter circle around the tile's first corner. */
const quarter = (at: Point, r: number) => `M${at(0, 0)}L${at(r, 0)}A${r} ${r} 0 0 1 ${at(0, r)}Z`
const H = TILE / 2
const DOT = TILE * 0.3

/** What is on a tile; what it leaves open again shows the ground. */
const KINDS: ((at: Point) => { shape: string; open?: string; inner?: string })[] = [
  (at) => ({ shape: quarter(at, TILE) }),
  (at) => ({
    shape: [H, TILE].map((y) => `M${at(0, y)}A${H} ${H} 0 0 1 ${at(TILE, y)}Z`).join(''),
  }),
  (at) => ({
    shape:
      `M${at(0, 0)}L${at(H, 0)}A${H} ${H} 0 0 1 ${at(TILE, H)}L${at(TILE, TILE)}` +
      `L${at(H, TILE)}A${H} ${H} 0 0 1 ${at(0, H)}Z`,
  }),
  (at) => ({
    shape: quarter(at, TILE),
    open: quarter(at, TILE * 0.64),
    inner: quarter(at, TILE * 0.3),
  }),
  (at) => ({ shape: `M${at(0, 0)}L${at(TILE, TILE)}L${at(0, TILE)}Z` }),
  (at) => ({
    shape:
      `M${at(H - DOT, H)}A${DOT} ${DOT} 0 1 1 ${at(H + DOT, H)}` +
      `A${DOT} ${DOT} 0 1 1 ${at(H - DOT, H)}Z`,
  }),
]

/** One path for each colour of each layer, the same on every draw. */
const LAYERS = (() => {
  let seed = 11
  const pick = <T,>(from: T[], but: (x: T) => boolean = () => false): T => {
    for (;;) {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      const one = from[Math.floor((seed / 4294967296) * from.length)]
      if (!but(one)) return one
    }
  }
  const layers = [0, 1, 2, 3].map(() => new Map<string, string>())
  const add = (layer: number, fill: string, d: string) =>
    layers[layer].set(fill, (layers[layer].get(fill) ?? '') + d)
  const above: string[] = []
  for (let row = 0; row < ROWS; row++)
    for (let column = 0; column < COLUMNS; column++) {
      // Neighbours differ, so each tile is seen as one.
      const ground = pick(GROUNDS, (g) => g === above[column] || g === above[column - 1])
      above[column] = ground
      const fill = pick(SHAPES, (s) => s === ground)
      const kind = pick(KINDS)
      const turns = pick([0, 1, 2, 3])
      const at: Point = (x, y) => {
        for (let i = 0; i < turns; i++) [x, y] = [TILE - y, x]
        return `${+(column * TILE + x).toFixed(2)} ${+(row * TILE + y).toFixed(2)}`
      }
      add(0, ground, `M${column * TILE} ${row * TILE}h${TILE}v${TILE}h${-TILE}z`)
      const { shape, open, inner } = kind(at)
      add(1, fill, shape)
      if (open) add(2, ground, open)
      if (inner) add(3, fill, inner)
    }
  return layers.map((layer) => [...layer])
})()

export function TileBand() {
  return (
    <svg className="tile-band" width={COLUMNS * TILE} height={ROWS * TILE} aria-hidden="true">
      {LAYERS.map((layer, i) => (
        // The grounds on whole pixels: no hairline between two tiles.
        <g key={i} shapeRendering={i === 0 ? 'crispEdges' : undefined}>
          {layer.map(([fill, d]) => (
            <path key={fill} d={d} style={{ fill }} />
          ))}
        </g>
      ))}
    </svg>
  )
}
