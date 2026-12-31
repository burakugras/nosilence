// SPDX-License-Identifier: AGPL-3.0-only
/* Simple line icons (24 x 24), drawn with the current text colour. */

const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  keyboard: 'M3 6h18v12H3zM7 10h1M11 10h2M16 10h1M8 14h8',
  crown: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  reply: 'M9 17l-5-5 5-5M4 12h11a5 5 0 015 5v2',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4',
  flag: 'M5 21V4M5 4h12l-2.5 4L17 12H5',
  plus: 'M12 5v14M5 12h14',
  hash: 'M5 9h14M4 15h14M10 3L8 21M16 3l-2 18',
  speaker: 'M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13',
  speakerOff: 'M11 5L6 9H3v6h3l5 4zM16 9l6 6M22 9l-6 6',
  mic: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  micOff:
    'M3 3l18 18M9 9v2a3 3 0 005 2.2M15 9.3V6a3 3 0 00-5.9-.7M5 11a7 7 0 0011.5 5.3M19 11a7 7 0 01-.6 2.8M12 18v3',
  headphones: 'M3 18v-6a9 9 0 0118 0v6M3 15h4v6H4a1 1 0 01-1-1zM17 15h4v5a1 1 0 01-1 1h-3z',
  // A handset, for calls in conversations (ADR 0110); turned down, it hangs up.
  phone:
    'M5.5 3.5h4l2 5-2.5 1.5a11 11 0 005 5l1.5-2.5 5 2v4a2 2 0 01-2 2A16 16 0 013.5 5.5a2 2 0 012-2z',
  headphonesOff: 'M3 3l18 18M3 18v-6a9 9 0 0115-6.7M21 12v6M3 15h4v6H4a1 1 0 01-1-1z',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  leave: 'M16 17l5-5-5-5M21 12H9M13 21H5a2 2 0 01-2-2V5a2 2 0 012-2h8',
  people: 'M9 4a4 4 0 100 8 4 4 0 000-8zM2 21a7 7 0 0114 0M16 4a4 4 0 010 8M22 21a7 7 0 00-5-6.7',
  lock: 'M6 11h12a2 2 0 012 2v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6a2 2 0 012-2zM8 11V7a4 4 0 018 0v4',
  // A note, for sound effects (ADR 0052).
  // A game controller, for the game being played (ADR 0117).
  gamepad:
    'M7 6.25h10a5 5 0 014.9 6l-.8 3.6a2.5 2.5 0 01-4.3 1.1l-2.3-2.7h-5l-2.3 2.7a2.5 2.5 0 01-4.3-1.1l-.8-3.6A5 5 0 017 6.25zM7.5 9.25v3M6 10.75h3M15 10.25h.01M17.5 11.75h.01',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  shield: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
  chevron: 'M6 9l6 6 6-6',
  back: 'M15 5l-7 7 7 7',
  send: 'M4 12l16-8-5 16-3.5-6.5zM11.5 13.5L20 4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  you: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  // Three dots: more actions in a menu (ADR 0075).
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  chat: 'M21 12a8 8 0 01-11.6 7.1L3 21l1.9-6.4A8 8 0 1121 12z',
  invite: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 3a4 4 0 100 8 4 4 0 000-8zM19 8v6M22 11h-6',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  pin: 'M9 3h6M10 3v6l-3 4h10l-3-4V3M12 13v8',
  paperclip: 'M21 11l-8.5 8.5a5 5 0 01-7-7L14 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 7',
  // A picture: a frame, a sun and hills (the media gallery).
  picture:
    'M4 4.5h16a1 1 0 011 1v13a1 1 0 01-1 1H4a1 1 0 01-1-1v-13a1 1 0 011-1zM8.5 8a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM3 17l5.5-4.5 4 3 4-4L21 16',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  stop: 'M6 6h12v12H6z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  file: 'M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8zM14 3v5h5',
  fileText: 'M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8zM14 3v5h5M9 13h6M9 17h6',
  fileArchive:
    'M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8zM14 3v5h5M11 5h1M11 8h1M11 11h1M10.5 14h2v3h-2z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  screen: 'M3 5h18v11H3zM8 21h8M12 16v5',
  camera:
    'M3 7h12a1 1 0 011 1v8a1 1 0 01-1 1H3a1 1 0 01-1-1V8a1 1 0 011-1zM16 10.5l6-3.5v10l-6-3.5',
  cameraOff:
    'M3 3l18 18M9.5 7H15a1 1 0 011 1v5.5M16 10.5l6-3.5v10l-3-1.75M14.5 17H3a1 1 0 01-1-1V8a1 1 0 011-1h1.5',
  // A person before a background that dissolves.
  blur: 'M12 6a3 3 0 100 6 3 3 0 000-6zM6.5 20a5.5 5.5 0 0111 0M3 8h.01M3 13h.01M3 18h.01M21 8h.01M21 13h.01M21 18h.01M6 4h.01M18 4h.01',
  // A picture to choose (a frame, a hill and the sun), not the camera.
  image:
    'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM4 16l5-5 4 4 2-2 5 5M15.5 8a1.5 1.5 0 100 3 1.5 1.5 0 000-3z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  // Larger, in its own page (the small stage), and what moves it.
  enlarge: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  popOut: 'M11 5H5a1 1 0 00-1 1v12a1 1 0 001 1h14a1 1 0 001-1v-5M14 4h6v6M20 4l-8 8',
  popIn: 'M11 5H5a1 1 0 00-1 1v12a1 1 0 001 1h14a1 1 0 001-1v-5M12 6v6h6M20 4l-8 8',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  bell: 'M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 003.4 0',
  at: 'M16 12a4 4 0 10-8 0 4 4 0 008 0zM16 12v1.5a2.5 2.5 0 005 0V12a9 9 0 10-3.5 7.1',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  // Taking a member out of a community, and banning them.
  'user-minus': 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 3a4 4 0 100 8 4 4 0 000-8zM22 11h-6',
  'user-x':
    'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 3a4 4 0 100 8 4 4 0 000-8zM17 8l5 5M22 8l-5 5',
  ban: 'M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8',
  poll: 'M5 20V10M12 20V4M19 20v-7',
  thread: 'M4 5h16v10H10l-5 4v-4H4zM8 9h8M8 12h5',
  bookmark: 'M6 3h12v18l-6-4.5L6 21z',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 014-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 01-4 4H4',
  place:
    'M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  forward: 'M14 5l7 7-7 7M21 12H10a6 6 0 00-6 6v1',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  smile: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01',
  bellOff:
    'M3 3l18 18M8.7 3.7A6 6 0 0118 8c0 3 .6 5 1.3 6.4M17 17H3s3-2 3-9c0-.5 0-1 .1-1.4M10.3 21a1.9 1.9 0 003.4 0',
  // A channel's or conversation's notification level; the bell stays for the
  // list of notifications.
  // A plug: another service, connected (webhooks, ADR 0123).
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4',
  // Bars: a community's statistics (ADR 0132).
  chart: 'M4 20h16M6.5 16v-4M11 16V6M15.5 16v-7M20 16v-2.5',
  // The whiteboard's tools (ADR 0133).
  eraser:
    'M8 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H8.5l-3-3a.7.7 0 010-.5zM9 11l5 5',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 115 0c0 1.7-2.5 2.2-2.5 4M12 17h.01',
  clip: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  megaphone:
    'M4 9.5h2.5L16 5v14l-9.5-4.5H4a1 1 0 01-1-1v-3a1 1 0 011-1zM7.5 15v3.5a1.5 1.5 0 003 0V16.2M19.5 9.5a3.5 3.5 0 010 5',
  megaphoneOff:
    'M3 3l18 18M16 11.5V5l-5.6 2.7M6.5 9.5H4a1 1 0 00-1 1v3a1 1 0 001 1h2.5l9.5 4.5v-2.5M7.5 15v3.5a1.5 1.5 0 003 0V16.2',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}
