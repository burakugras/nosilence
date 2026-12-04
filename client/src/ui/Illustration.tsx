// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Quiet line drawings for empty places (ADR 0048): thin strokes in the
 * text's colour, so they follow the theme. Drawn for Nosilence; to replace
 * them with commissioned art, change the scenes here.
 */
import type { ReactNode } from 'react'

const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="2.2" className="ill-fill" />

/** The soft colour patch behind a small scene. */
const blob = <circle cx="80" cy="62" r="46" className="ill-blob" />

const SCENES = {
  /** Someone with headphones waving hello: an empty channel or conversation. */
  hello: {
    box: '0 0 160 120',
    art: (
      <>
        {blob}
        <path d="M44 112c0-24 16-36 36-36s36 12 36 36" />
        <circle cx="80" cy="48" r="18" />
        <path d="M58 48a22 22 0 0 1 44 0" />
        <rect x="54" y="42" width="9" height="16" rx="4" />
        <rect x="97" y="42" width="9" height="16" rx="4" />
        {dot(73, 48)}
        {dot(87, 48)}
        <path d="M74 55q6 5 12 0" />
        <path d="M110 94c8-8 12-20 12-32" />
        <circle cx="122" cy="55" r="6" />
        <path d="M133 44l6-6M135 57h8" />
      </>
    ),
  },
  /** A moon and sleepy z's: nobody around right now. */
  quiet: {
    box: '0 0 160 120',
    art: (
      <>
        {blob}
        <path d="M86 24a36 36 0 1 0 32 54a28 28 0 1 1-32-54z" />
        <path d="M112 30h12l-12 12h12M128 14h8l-8 8h8" />
      </>
    ),
  },
  /** A paper plane: messages and requests. */
  letters: {
    box: '0 0 160 120',
    art: (
      <>
        {blob}
        <path d="M30 66l98-38l-32 72l-18-26z" />
        <path d="M78 74l50-46M78 74l6 18l12 8" />
        <path d="M14 98c10-4 18-10 22-20" strokeDasharray="2 8" />
      </>
    ),
  },
  /** A calendar with a tick: events. */
  calendar: {
    box: '0 0 160 120',
    art: (
      <>
        {blob}
        <rect x="40" y="30" width="80" height="76" rx="10" />
        <path d="M40 52H120M62 22v14M98 22v14" />
        <path d="M64 78l10 10l20-20" />
      </>
    ),
  },
  /** A magnifier: nothing found, nothing kept. */
  search: {
    box: '0 0 160 120',
    art: (
      <>
        {blob}
        <circle cx="72" cy="56" r="28" />
        <path d="M58 46a16 16 0 0 1 12-8" />
        <path d="M93 77l24 24" strokeWidth="8" />
      </>
    ),
  },
  /** The big background: two friends with headphones, their voices meeting. */
  meadow: {
    box: '0 0 480 220',
    art: (
      <>
        <circle cx="150" cy="150" r="58" className="ill-blob" />
        <circle cx="330" cy="150" r="58" className="ill-blob" />
        <path d="M40 192H440" />
        <circle cx="150" cy="124" r="14" />
        <path d="M134 124a16 16 0 0 1 32 0" />
        <path d="M128 192c0-28 10-44 22-44s22 16 22 44" />
        <path d="M184 116a18 18 0 0 1 0 26M196 108a30 30 0 0 1 0 42" />
        <circle cx="330" cy="124" r="14" />
        <path d="M314 124a16 16 0 0 1 32 0" />
        <path d="M308 192c0-28 10-44 22-44s22 16 22 44" />
        <path d="M296 116a18 18 0 0 0 0 26M284 108a30 30 0 0 0 0 42" />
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
      strokeWidth="3"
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
