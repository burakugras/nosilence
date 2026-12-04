// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Quiet line drawings for empty places (ADR 0048): thin strokes in the
 * text's colour, so they follow the theme. Drawn for Nosilence; to replace
 * them with commissioned art, change the scenes here.
 */
import type { ReactNode } from 'react'

const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="1.4" className="ill-fill" />

/** A small "+" sparkle. */
const spark = (x: number, y: number, s = 4) => (
  <path d={`M${x - s} ${y}h${2 * s}M${x} ${y - s}v${2 * s}`} />
)

const SCENES = {
  /** Someone with headphones waving hello: an empty channel or conversation. */
  hello: {
    box: '0 0 200 140',
    art: (
      <>
        <path d="M20 124H180" />
        <path d="M38 30h32a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8H46l-8 8v-8a8 8 0 0 1-8-8V38a8 8 0 0 1 8-8z" />
        <path d="M42 45q4-6 8 0t8 0t8 0" />
        <path d="M70 124c0-32 8-48 22-48s22 16 22 48" />
        <circle cx="92" cy="52" r="16" />
        <path d="M74 52a18 18 0 0 1 36 0" />
        <rect x="70" y="48" width="7" height="12" rx="3" />
        <rect x="107" y="48" width="7" height="12" rx="3" />
        {dot(87, 52)}
        {dot(97, 52)}
        <path d="M88 58q4 4 8 0" />
        <path d="M108 86c12-8 18-20 20-32" />
        <circle cx="129" cy="50" r="4" />
        <path d="M136 42l6-4M138 52h7M133 34l4-6" />
        <path d="M76 88c-6 10-6 20-2 28" />
        <path d="M150 124l4-16h16l4 16" />
        <path d="M162 108c-4-12-12-16-16-18M162 108c2-14 10-20 16-22" />
        {spark(160, 30)}
        {spark(30, 96, 3)}
      </>
    ),
  },
  /** Resting with a mug and a sleeping cat: nobody around right now. */
  quiet: {
    box: '0 0 200 140',
    art: (
      <>
        <path d="M16 124H184" />
        <path d="M166 22a14 14 0 1 0 12 22a11 11 0 1 1-12-22z" />
        {spark(30, 28)}
        {spark(122, 22, 3)}
        {spark(46, 54, 3)}
        <path d="M56 124c-10 0-12-24 4-32c16-8 50-6 58 8c6 12 2 24-10 24z" />
        <circle cx="84" cy="58" r="14" />
        <path d="M79 58q2 2 4 0M87 58q2 2 4 0M81 64q3 3 6 0" />
        <path d="M74 76q10 8 20 0" />
        <path d="M72 96c0-14 6-22 14-22c10 0 14 10 14 22" />
        <path d="M100 96c12 0 22 4 30 10M98 104c10 4 20 8 28 12" />
        <rect x="90" y="82" width="10" height="10" rx="2" />
        <path d="M100 85q4 2 0 6" />
        <path d="M95 76q-3-4 0-8q3-4 0-8" />
        <path d="M140 124c-2-12 8-18 20-16s16 12 12 16z" />
        <path d="M172 122c10-2 12-10 6-14" />
        <path d="M137 111l1-6l4 4M143 109l3-5l2 6" />
        <path d="M150 92h6l-6 6h6M161 82h4l-4 4h4" />
      </>
    ),
  },
  /** A paper plane on its way to an envelope: messages and requests. */
  letters: {
    box: '0 0 200 140',
    art: (
      <>
        <path d="M28 34h40a8 8 0 0 0-8-10a10 10 0 0 0-18-2a7 7 0 0 0-14 12z" />
        <path d="M20 110c30 10 40-30 20-40s0-30 30-20c20 6 30 10 48 2" strokeDasharray="4 6" />
        <path d="M118 52l60-24l-26 52l-11-18z" />
        <path d="M141 62l37-34M141 62l3 14l8 4" />
        <rect x="130" y="96" width="48" height="32" rx="3" />
        <path d="M130 99l24 17l24-17" />
        {spark(100, 110, 3)}
        {spark(186, 70, 3)}
      </>
    ),
  },
  /** A calendar with a day circled and a balloon: events. */
  calendar: {
    box: '0 0 200 140',
    art: (
      <>
        <rect x="50" y="30" width="90" height="90" rx="8" />
        <path d="M50 50H140M72 24v12M118 24v12" />
        {[0, 1, 2, 3].flatMap((r) =>
          [0, 1, 2, 3, 4].map((c) => (
            <circle
              key={`${r}${c}`}
              cx={64 + c * 16}
              cy={64 + r * 14}
              r="1.4"
              className="ill-fill"
            />
          )),
        )}
        <circle cx="112" cy="92" r="9" />
        <ellipse cx="166" cy="50" rx="13" ry="16" />
        <path d="M164 66l2 3l2-3M166 69c-5 15 7 27-1 43" />
        <path d="M24 60l6 4M30 90l-6 6M156 100l6 2" />
        {spark(34, 38, 3)}
        {spark(178, 18, 3)}
      </>
    ),
  },
  /** A magnifier over pages: nothing found, nothing kept. */
  search: {
    box: '0 0 200 140',
    art: (
      <>
        <g transform="rotate(-6 75 83)">
          <rect x="40" y="40" width="70" height="86" rx="6" />
          <path d="M52 58h40M52 72h46M52 86h30M52 100h40" />
        </g>
        <circle cx="132" cy="70" r="24" />
        <path d="M120 62a12 12 0 0 1 10-8" />
        <path d="M149 87l22 22" strokeWidth="6" />
        {spark(170, 36)}
        {spark(30, 30, 3)}
        <path d="M20 128H180" />
      </>
    ),
  },
  /**
   * The big background: two friends on hills far apart, their voices meeting
   * in between, a tree, the sun and birds.
   */
  meadow: {
    box: '0 0 480 220',
    art: (
      <>
        <path d="M0 200c80-30 150-20 220-4s140-26 260-10" />
        <path d="M0 214c120-10 300 8 480-6" />
        <path d="M70 188v-36" />
        <path d="M48 146c-12-14 2-38 22-36c18-6 34 14 24 32c-4 10-40 12-46 4z" />
        <path d="M70 160l-10-8M70 170l9-7" />
        <circle cx="170" cy="128" r="10" />
        <path d="M158 128a12 12 0 0 1 24 0" />
        <path d="M160 186c0-26 4-40 10-40s10 14 10 40" />
        <path d="M178 154c8-8 12-16 12-24" />
        <path d="M196 120a14 14 0 0 1 0 20M204 114a22 22 0 0 1 0 32" />
        <path d="M218 128c32-28 72-28 100 8" strokeDasharray="3 7" />
        <path d="M334 132a14 14 0 0 0 0 20M326 126a22 22 0 0 0 0 32" />
        <circle cx="360" cy="140" r="10" />
        <path d="M348 140a12 12 0 0 1 24 0" />
        <path d="M348 192c0-22 4-32 12-32s12 10 12 20" />
        <path d="M372 180h22l6-16h-22zM366 190h36" />
        <circle cx="420" cy="50" r="18" />
        <path d="M420 20v-8M420 88v-8M390 50h-8M458 50h-8M399 29l-6-6M447 77l-6-6M441 29l6-6" />
        <path d="M250 50q6-6 12 0q6-6 12 0M282 36q4-4 8 0q4-4 8 0" />
        <path d="M110 60h40a8 8 0 0 0-8-10a10 10 0 0 0-18-2a7 7 0 0 0-14 12z" />
        <path d="M300 96h28a6 6 0 0 0-6-8a8 8 0 0 0-14-1a5 5 0 0 0-8 9z" />
        {spark(240, 160, 3)}
        {spark(440, 140, 3)}
      </>
    ),
  },
} satisfies Record<string, { box: string; art: ReactNode }>

export type Scene = keyof typeof SCENES

/** A drawing; decorative, so screen readers skip it. */
export function Illustration({ scene, className }: { scene: Scene; className?: string }) {
  const { box, art } = SCENES[scene]
  return (
    <svg
      className={className ? `illustration ${className}` : 'illustration'}
      viewBox={box}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-scene={scene}
    >
      {art}
    </svg>
  )
}

/** An empty place: a small drawing above its words. */
export function EmptyState({
  scene,
  children,
  className,
}: {
  scene: Scene
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className ? `empty-state ${className}` : 'empty-state'}>
      <Illustration scene={scene} />
      <div className="empty-state-text">{children}</div>
    </div>
  )
}

/** The big faint scene behind a page; it never takes a click. */
export function Backdrop({ scene = 'meadow' }: { scene?: Scene }) {
  return <Illustration scene={scene} className="backdrop" />
}
