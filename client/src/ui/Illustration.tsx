// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Illustrations for empty places (ADR 0048): flat, coloured scenes with a
 * small story, drawn for Nosilence. One tight palette (the accent's purples,
 * gold and pink, skin and ink) set in index.css, so both themes stay in step.
 * To replace them with commissioned art, change the scenes here.
 */
import type { ReactNode } from 'react'

type Tone =
  | 'bg'
  | 'pale'
  | 'soft'
  | 'accent'
  | 'deep'
  | 'ink'
  | 'gold'
  | 'pink'
  | 'rose'
  | 'skin'
  | 'skin-d'
  | 'white'
  | 'night'
  | 'shadow'
  | 'lens'

/** Fill classes and stroke classes for the palette. */
const f = (tone: Tone) => `f-${tone}`
const s = (tone: Tone) => `s-${tone}`

/** A four-point sparkle. */
const sparkle = (x: number, y: number, r: number, tone: Tone = 'gold') => (
  <path
    className={f(tone)}
    d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
  />
)

/** A small puffy cloud, its bottom-left corner at x, y. */
const cloud = (x: number, y: number, k = 1) => (
  <path
    className={f('white')}
    transform={`translate(${x} ${y}) scale(${k})`}
    d="M0 0h40a10 10 0 0 0-5-18a13 13 0 0 0-24-4a9 9 0 0 0-11 22z"
  />
)

/** The soft round shape behind a small scene. */
const backing = (
  <path
    className={f('bg')}
    d="M34 96c-6-42 30-76 82-78c50-2 92 24 94 66c2 46-34 80-90 82c-52 2-80-28-86-70z"
  />
)

/**
 * Our character, mid-wave with big headphones; standing with the feet at
 * (120, 158) in the hello scene's units. `body` colours the hoodie.
 */
function Waver({ body = 'accent', jump = true }: { body?: Tone; jump?: boolean }) {
  return (
    <>
      <ellipse className={f('shadow')} cx="120" cy="164" rx="32" ry="5" />
      {jump ? (
        <>
          <path className={s('ink')} strokeWidth="11" d="M112 122L104 142L94 152" />
          <path className={s('ink')} strokeWidth="11" d="M128 122L138 140L152 144" />
          <ellipse
            className={f('pink')}
            cx="90"
            cy="154"
            rx="9"
            ry="5"
            transform="rotate(-12 90 154)"
          />
          <ellipse
            className={f('pink')}
            cx="156"
            cy="145"
            rx="9"
            ry="5"
            transform="rotate(24 156 145)"
          />
        </>
      ) : (
        <>
          <path className={s('ink')} strokeWidth="11" d="M112 122L110 154" />
          <path className={s('ink')} strokeWidth="11" d="M128 122L130 154" />
          <ellipse className={f('pink')} cx="106" cy="157" rx="9" ry="5" />
          <ellipse className={f('pink')} cx="134" cy="157" rx="9" ry="5" />
        </>
      )}
      {/* The arm behind, then the hoodie with its shaded side and pocket. */}
      <path className={s('deep')} strokeWidth="10" d="M137 92Q150 102 154 116" />
      <circle className={f('skin')} cx="155" cy="120" r="6" />
      <path className={f(body)} d="M100 86Q120 77 140 86L144 124Q120 132 97 124Z" />
      <path
        className={f('deep')}
        opacity="0.35"
        d="M130 81Q137 83 140 86L144 124Q137 127 130 128Z"
      />
      <path className={f('deep')} opacity="0.3" d="M108 110h24l-2 9q-10 4-20 0z" />
      <path className={s('white')} strokeWidth="2" opacity="0.7" d="M114 88l2 12M126 88l-2 12" />
      {/* The waving arm. */}
      <path className={s(body)} strokeWidth="10" d="M103 92Q89 84 86 62" />
      <circle className={f('skin')} cx="85" cy="56" r="7" />
      <path className={s('gold')} strokeWidth="3" d="M71 50l-8-4M72 62h-9M76 40l-5-7" />
      {/* Head, hair, face, headphones. */}
      <rect className={f('skin-d')} x="115" y="74" width="10" height="9" rx="3" />
      <circle className={f('skin')} cx="120" cy="62" r="20" />
      <path
        className={f('ink')}
        d="M100 60Q99 39 120 39Q142 39 141 60Q135 49 124 52Q112 45 106 55Q103 56 100 60Z"
      />
      <ellipse className={f('ink')} cx="113" cy="64" rx="2.2" ry="3" />
      <ellipse className={f('ink')} cx="127" cy="64" rx="2.2" ry="3" />
      <circle className={f('rose')} cx="108" cy="71" r="3.4" />
      <circle className={f('rose')} cx="132" cy="71" r="3.4" />
      <path className={f('ink')} d="M114 71Q120 80 126 71Z" />
      <path className={s('deep')} strokeWidth="5" d="M98 64Q97 33 120 33Q143 33 142 64" />
      <rect className={f('gold')} x="91" y="55" width="11" height="18" rx="5" />
      <rect className={f('gold')} x="138" y="55" width="11" height="18" rx="5" />
    </>
  )
}

const SCENES = {
  /** Our character jumps and waves, a voice bubble beside them: an empty channel. */
  hello: {
    box: '0 0 240 180',
    art: (
      <>
        {backing}
        {sparkle(52, 44, 6)}
        {sparkle(204, 130, 5, 'pink')}
        <rect
          className={f('pink')}
          x="38"
          y="116"
          width="9"
          height="4"
          rx="2"
          transform="rotate(-30 42 118)"
        />
        <rect
          className={f('accent')}
          x="190"
          y="98"
          width="9"
          height="4"
          rx="2"
          transform="rotate(25 194 100)"
        />
        <circle className={f('gold')} cx="58" cy="140" r="3" />
        <circle className={f('soft')} cx="214" cy="80" r="4" />
        <Waver />
        <path
          className={f('white')}
          d="M160 26h44a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-30l-11 10v-10h-3a10 10 0 0 1-10-10v-20a10 10 0 0 1 10-10z"
        />
        {[8, 16, 24, 14, 8].map((h, i) => (
          <rect
            key={i}
            className={f(i === 2 ? 'pink' : 'accent')}
            x={168 + i * 8}
            y={46 - h / 2}
            width="4.5"
            height={h}
            rx="2.25"
          />
        ))}
      </>
    ),
  },
  /** A cat asleep on a cushion under a moonlit window, tea steaming: nobody around. */
  quiet: {
    box: '0 0 240 180',
    art: (
      <>
        {backing}
        <circle className={f('night')} cx="156" cy="62" r="38" />
        <path className={f('gold')} d="M170 36a16 16 0 1 0 10 28a13 13 0 1 1-10-28z" />
        {sparkle(136, 44, 4, 'white')}
        <circle className={f('white')} cx="140" cy="80" r="1.6" />
        <circle className={f('white')} cx="128" cy="62" r="1.3" />
        <circle className={f('white')} cx="160" cy="88" r="1.3" />
        {cloud(146, 92, 0.6)}
        <circle className={s('pale')} strokeWidth="6" cx="156" cy="62" r="38" />
        <path className={s('pale')} strokeWidth="4" d="M156 24v76M118 62h76" />
        <ellipse className={f('shadow')} cx="98" cy="156" rx="50" ry="6" />
        <ellipse className={f('pink')} cx="98" cy="146" rx="48" ry="13" />
        <ellipse className={f('rose')} cx="98" cy="141" rx="44" ry="10" />
        {/* The cat, curled up. */}
        <path className={s('soft')} strokeWidth="8" d="M126 136Q140 146 122 150Q104 152 96 144" />
        <ellipse className={f('soft')} cx="100" cy="126" rx="31" ry="18" />
        <path
          className={f('accent')}
          opacity="0.35"
          d="M72 132Q100 150 130 130Q126 144 100 145Q78 145 72 132Z"
        />
        <path className={f('soft')} d="M64 114l1-13l10 8zM76 109l9-9l3 12z" />
        <path className={f('rose')} d="M66 112l1-6l4 4zM79 107l4-4l1 5z" />
        <circle className={f('soft')} cx="74" cy="122" r="13" />
        <path className={s('ink')} strokeWidth="2" d="M67 123q3 2.5 6 0M77 123q3 2.5 6 0" />
        <circle className={f('rose')} cx="67" cy="128" r="2.4" />
        <circle className={f('rose')} cx="83" cy="128" r="2.4" />
        <path className={s('accent')} strokeWidth="3" d="M54 96h8l-8 8h8M42 80h6l-6 6h6" />
        {/* Tea. */}
        <rect className={f('gold')} x="176" y="132" width="20" height="22" rx="5" />
        <path className={s('gold')} strokeWidth="4" d="M196 137q9 3 0 11" />
        <path className={s('soft')} strokeWidth="2.5" d="M181 124q-4-6 0-12M190 124q-4-6 0-12" />
      </>
    ),
  },
  /** A paper plane looping in with a letter for the mailbox: messages and requests. */
  letters: {
    box: '0 0 240 180',
    art: (
      <>
        {backing}
        {cloud(150, 44, 0.8)}
        {cloud(36, 64, 0.6)}
        <path
          className={s('soft')}
          strokeWidth="2.5"
          strokeDasharray="3 7"
          d="M154 76C138 70 128 58 136 48C144 38 160 46 152 56C144 66 124 62 116 34"
        />
        <path className={f('white')} d="M152 78L210 50L186 98L176 82Z" />
        <path className={f('pale')} d="M176 82L210 50L182 88Z" />
        <path className={f('soft')} d="M176 82L180 96L186 98Z" />
        {sparkle(208, 112, 5)}
        {sparkle(120, 34, 4, 'pink')}
        {/* The mailbox, its flag up, a letter waiting. */}
        <ellipse className={f('shadow')} cx="74" cy="160" rx="30" ry="5" />
        <rect className={f('deep')} x="68" y="118" width="10" height="42" rx="3" />
        <path className={f('accent')} d="M46 124V102a20 20 0 0 1 20-20h14a20 20 0 0 1 20 20v22Z" />
        <path className={f('deep')} opacity="0.45" d="M46 124V102a12 12 0 0 1 24 0v22Z" />
        <rect className={f('ink')} x="50" y="104" width="16" height="5" rx="2.5" opacity="0.6" />
        <g transform="rotate(-14 56 100)">
          <rect className={f('white')} x="44" y="88" width="26" height="17" rx="2" />
          <path className={s('soft')} strokeWidth="2" d="M45 89l12 9l12-9" />
          <circle className={f('pink')} cx="57" cy="99" r="3" />
        </g>
        <path className={s('ink')} strokeWidth="3" d="M98 92V68" />
        <path className={f('pink')} d="M98 66h16l-4 6l4 6h-16z" />
      </>
    ),
  },
  /** A calendar with a starred day and balloons tied to it: events. */
  calendar: {
    box: '0 0 240 180',
    art: (
      <>
        {backing}
        <ellipse className={f('shadow')} cx="112" cy="156" rx="52" ry="6" />
        <rect className={f('white')} x="62" y="50" width="100" height="100" rx="14" />
        <path className={f('accent')} d="M62 64a14 14 0 0 1 14-14h72a14 14 0 0 1 14 14v12H62z" />
        <rect className={f('deep')} x="82" y="38" width="9" height="22" rx="4.5" />
        <rect className={f('deep')} x="134" y="38" width="9" height="22" rx="4.5" />
        {[0, 1, 2].flatMap((r) =>
          [0, 1, 2, 3].map((c) =>
            r === 1 && c === 2 ? null : (
              <rect
                key={`${r}${c}`}
                className={f('pale')}
                x={74 + c * 21}
                y={88 + r * 18}
                width="14"
                height="11"
                rx="3"
              />
            ),
          ),
        )}
        <circle className={f('gold')} cx="123" cy="112" r="11" />
        {sparkle(123, 112, 6, 'white')}
        {/* Balloons on strings. */}
        <path
          className={s('soft')}
          strokeWidth="2"
          d="M168 140C172 120 176 100 178 84M168 140C182 120 196 100 200 70M168 140C180 128 200 116 212 103"
        />
        <ellipse className={f('pink')} cx="178" cy="68" rx="13" ry="16" />
        <ellipse className={f('gold')} cx="200" cy="54" rx="13" ry="16" />
        <ellipse className={f('accent')} cx="212" cy="88" rx="12" ry="15" />
        <ellipse className={f('white')} cx="173" cy="62" rx="3" ry="5" opacity="0.6" />
        <ellipse className={f('white')} cx="195" cy="48" rx="3" ry="5" opacity="0.6" />
        <ellipse className={f('white')} cx="207" cy="82" rx="3" ry="5" opacity="0.6" />
        {sparkle(44, 70, 6)}
        <rect
          className={f('pink')}
          x="40"
          y="112"
          width="9"
          height="4"
          rx="2"
          transform="rotate(30 44 114)"
        />
        <circle className={f('soft')} cx="56" cy="136" r="3.5" />
      </>
    ),
  },
  /** A big magnifier over pages, puzzled: nothing found, nothing kept. */
  search: {
    box: '0 0 240 180',
    art: (
      <>
        {backing}
        <ellipse className={f('shadow')} cx="116" cy="158" rx="56" ry="6" />
        <rect
          className={f('pale')}
          x="54"
          y="50"
          width="72"
          height="92"
          rx="9"
          transform="rotate(-9 90 96)"
        />
        <rect
          className={f('white')}
          x="70"
          y="44"
          width="72"
          height="92"
          rx="9"
          transform="rotate(4 106 90)"
        />
        <g transform="rotate(4 106 90)" className={f('pale')}>
          <rect x="80" y="58" width="44" height="6" rx="3" />
          <rect x="80" y="72" width="52" height="6" rx="3" />
          <rect x="80" y="86" width="34" height="6" rx="3" />
          <rect x="80" y="100" width="46" height="6" rx="3" />
        </g>
        <path className={s('deep')} strokeWidth="13" d="M168 120L194 146" />
        <path className={s('gold')} strokeWidth="13" d="M182 134L194 146" />
        <circle className={f('lens')} cx="150" cy="100" r="28" />
        <circle className={s('accent')} strokeWidth="9" cx="150" cy="100" r="28" />
        <path className={s('white')} strokeWidth="4" d="M135 92a16 16 0 0 1 11-10" />
        <path className={s('deep')} strokeWidth="4" d="M144 95q0-8 7-8q8 0 8 7q0 5-8 7v4" />
        <circle className={f('deep')} cx="151" cy="113" r="2.6" />
        {sparkle(196, 54, 6)}
        {sparkle(42, 48, 4, 'pink')}
        <circle className={f('soft')} cx="206" cy="96" r="3.5" />
      </>
    ),
  },
  /**
   * The big background: two friends on hills far apart, waving, their voices
   * travelling to each other as notes, under the sun.
   */
  meadow: {
    box: '0 0 480 220',
    art: (
      <>
        <circle className={f('gold')} cx="196" cy="42" r="22" />
        {cloud(206, 56, 0.9)}
        {cloud(318, 32, 0.7)}
        <path className={f('pale')} d="M0 150C80 112 160 118 240 140S400 110 480 128V220H0Z" />
        <path className={f('soft')} d="M0 188C60 150 150 148 210 182C226 192 236 206 240 220H0Z" />
        <path className={f('soft')} d="M250 220C270 182 350 152 480 166V220Z" />
        <g transform="translate(18 21) scale(0.78)">
          <Waver />
        </g>
        <g transform="translate(480 6) scale(-0.8 0.8)">
          <Waver body="pink" jump={false} />
        </g>
        <path
          className={s('gold')}
          strokeWidth="4"
          d="M150 92a18 18 0 0 1 0 26M162 84a30 30 0 0 1 0 42"
        />
        <path
          className={s('gold')}
          strokeWidth="4"
          d="M326 90a18 18 0 0 0 0 26M314 82a30 30 0 0 0 0 42"
        />
        {[
          [200, 92],
          [240, 72],
          [276, 94],
        ].map(([x, y], i) => (
          <g key={i} className={f(i === 1 ? 'pink' : 'accent')}>
            <ellipse cx={x} cy={y + 14} rx="6" ry="4.5" transform={`rotate(-20 ${x} ${y + 14})`} />
            <rect x={x + 4} y={y - 6} width="2.6" height="20" rx="1.3" />
            <path d={`M${x + 4} ${y - 6}q10 2 10 10q-4-4-10-4z`} />
          </g>
        ))}
        {sparkle(232, 128, 5)}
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
      strokeLinecap="round"
      strokeLinejoin="round"
      data-scene={scene}
    >
      {art}
    </svg>
  )
}

/** An empty place: a drawing above its words. */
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

/** The big scene behind a page; it never takes a click. */
export function Backdrop({ scene = 'meadow' }: { scene?: Scene }) {
  return <Illustration scene={scene} className="backdrop" />
}
