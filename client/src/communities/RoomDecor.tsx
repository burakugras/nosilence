// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The voice room's furnishings (ADR 0083): a lounge at night. A window on the
 * city, a shelf, a floor lamp and a plant round the walls; a mug, a game pad
 * and a bowl of snacks on the table. Pictures only, hidden from screen readers.
 */

/** The window, the shelf, the lamp and the plant: round the room's walls. */
export function RoomWalls() {
  return (
    <div className="room-walls" aria-hidden="true">
      <svg className="room-window" viewBox="0 0 220 120">
        <rect width="220" height="120" rx="10" fill="#151033" />
        <circle cx="170" cy="34" r="16" fill="#fde68a" />
        <circle cx="162" cy="29" r="14" fill="#151033" />
        <g fill="#fff" opacity=".7">
          <circle cx="30" cy="22" r="1.5" />
          <circle cx="70" cy="12" r="1.2" />
          <circle cx="120" cy="44" r="1.4" />
          <circle cx="206" cy="70" r="1.2" />
        </g>
        <g fill="#3b2f7a">
          <rect x="8" y="70" width="26" height="50" />
          <rect x="38" y="54" width="20" height="66" />
          <rect x="62" y="78" width="30" height="42" />
          <rect x="96" y="62" width="18" height="58" />
          <rect x="118" y="84" width="40" height="36" />
          <rect x="162" y="68" width="22" height="52" />
          <rect x="188" y="80" width="26" height="40" />
        </g>
        <g fill="#fbbf24" opacity=".8">
          <rect x="44" y="64" width="4" height="5" />
          <rect x="44" y="78" width="4" height="5" />
          <rect x="101" y="74" width="4" height="5" />
          <rect x="170" y="78" width="4" height="5" />
          <rect x="14" y="82" width="4" height="5" />
        </g>
        <rect
          x="4"
          y="4"
          width="212"
          height="112"
          rx="8"
          fill="none"
          stroke="#4b3f8f"
          strokeWidth="8"
        />
        <line x1="110" y1="0" x2="110" y2="120" stroke="#4b3f8f" strokeWidth="6" />
      </svg>
      <svg className="room-shelf" viewBox="0 0 140 48">
        <rect x="12" y="10" width="12" height="30" rx="2" fill="#f472b6" />
        <rect x="26" y="16" width="10" height="24" rx="2" fill="#38bdf8" />
        <rect x="38" y="6" width="14" height="34" rx="2" fill="#fbbf24" />
        <path d="M90 40 q8 -30 22 -24 q-6 12 -2 24z" fill="#34d399" />
        <rect x="86" y="28" width="22" height="12" rx="3" fill="#e879f9" />
        <rect y="40" width="140" height="8" rx="3" fill="#4b3f8f" />
      </svg>
      <div className="room-lamp">
        <svg viewBox="0 0 56 200">
          <rect x="26" y="40" width="5" height="150" fill="#4b3f8f" />
          <path d="M6 40 h44 l-10 -34 h-24z" fill="#fbbf24" />
          <ellipse cx="28" cy="192" rx="22" ry="6" fill="#4b3f8f" />
        </svg>
      </div>
      <svg className="room-plant" viewBox="0 0 66 116">
        <path
          d="M20 94 q-30 -60 -6 -90 q10 40 6 90z M20 94 q20 -50 44 -60 q-14 40 -44 60z"
          fill="#34d399"
        />
        <rect x="4" y="86" width="32" height="30" rx="6" fill="#f97316" />
      </svg>
    </div>
  )
}

/** A mug, a game pad and a bowl of snacks: on the table. */
export function TableThings() {
  return (
    <>
      <svg className="room-mug" viewBox="0 0 40 50" aria-hidden="true">
        <path
          d="M12 20 q-4 -8 2 -14 M20 20 q-4 -8 2 -14"
          stroke="#fff"
          strokeOpacity=".5"
          strokeWidth="2"
          fill="none"
        />
        <rect x="6" y="26" width="22" height="22" rx="4" fill="#fff" />
        <path d="M28 31 q9 0 9 7 q0 7 -9 7" fill="none" stroke="#fff" strokeWidth="3" />
      </svg>
      <svg className="room-pad" viewBox="0 0 64 26" aria-hidden="true">
        <path
          d="M14 24 q-10 0 -12 -10 q-2 -12 10 -12 h40 q12 0 10 12 q-2 10 -12 10 q-6 0 -10 -6 h-16 q-4 6 -10 6z"
          fill="#1f2937"
        />
        <circle cx="14" cy="12" r="3" fill="#4ade80" />
        <circle cx="50" cy="10" r="2.5" fill="#f472b6" />
        <circle cx="56" cy="16" r="2.5" fill="#38bdf8" />
      </svg>
      <svg className="room-bowl" viewBox="0 0 36 22" aria-hidden="true">
        <circle cx="10" cy="8" r="4" fill="#f97316" />
        <circle cx="18" cy="6" r="4" fill="#fde68a" />
        <circle cx="26" cy="8" r="4" fill="#f97316" />
        <path d="M2 12 a16 9 0 0 0 32 0z" fill="#fbbf24" />
      </svg>
    </>
  )
}
