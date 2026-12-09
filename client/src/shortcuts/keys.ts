// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keyboard shortcuts (ADR 0054): fixed, the same for everyone, and listed in
 * one place so the help (Ctrl+/) and the handlers agree. "Mod" is Ctrl, or
 * Cmd on a Mac. They work while the app is in front.
 */

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')

type Keys = {
  key: string
  mod?: boolean
  alt?: boolean
  shift?: boolean
}

/** True when the event is exactly these keys (no other modifier held). */
export function pressed(e: KeyboardEvent, k: Keys) {
  const mod = isMac ? e.metaKey : e.ctrlKey
  const other = isMac ? e.ctrlKey : e.metaKey
  return (
    e.key.toLowerCase() === k.key.toLowerCase() &&
    mod === !!k.mod &&
    e.altKey === !!k.alt &&
    e.shiftKey === !!k.shift &&
    !other
  )
}

export const KEYS = {
  help: { key: '/', mod: true },
  mute: { key: 'm', mod: true, shift: true },
  deafen: { key: 'd', mod: true, shift: true },
  previousChannel: { key: 'ArrowUp', alt: true },
  nextChannel: { key: 'ArrowDown', alt: true },
  previousUnread: { key: 'ArrowUp', alt: true, shift: true },
  nextUnread: { key: 'ArrowDown', alt: true, shift: true },
  previousCommunity: { key: 'ArrowUp', mod: true, alt: true },
  nextCommunity: { key: 'ArrowDown', mod: true, alt: true },
} satisfies Record<string, Keys>

const NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' }

/** A window is open over the page: moving around would change what is under it. */
export const modalOpen = () => !!document.querySelector('[aria-modal="true"]')

/** The keys as shown, one label per key: ["Ctrl", "Shift", "M"]. */
export function keyLabels(k: Keys): string[] {
  return [
    ...(k.mod ? [isMac ? '⌘' : 'Ctrl'] : []),
    ...(k.alt ? [isMac ? '⌥' : 'Alt'] : []),
    ...(k.shift ? ['Shift'] : []),
    NAMES[k.key] ?? (k.key.length === 1 ? k.key.toUpperCase() : k.key),
  ]
}

/** For `aria-keyshortcuts`: "Control+Shift+M". */
export const ariaKeys = (k: Keys) =>
  [
    ...(k.mod ? [isMac ? 'Meta' : 'Control'] : []),
    ...(k.alt ? ['Alt'] : []),
    ...(k.shift ? ['Shift'] : []),
    k.key.length === 1 ? k.key.toUpperCase() : k.key,
  ].join('+')

/** For a button's tooltip: "Mute (Ctrl+Shift+M)". */
export const withKeys = (label: string, k: Keys) => `${label} (${keyLabels(k).join('+')})`

/** What the help lists, in groups. */
export const HELP: { title: string; items: { label: string; keys: Keys[] }[] }[] = [
  {
    title: 'Moving around',
    items: [
      { label: 'Quick switcher', keys: [{ key: 'k', mod: true }] },
      { label: 'Previous or next channel', keys: [KEYS.previousChannel, KEYS.nextChannel] },
      { label: 'Previous or next unread channel', keys: [KEYS.previousUnread, KEYS.nextUnread] },
      { label: 'Previous or next community', keys: [KEYS.previousCommunity, KEYS.nextCommunity] },
    ],
  },
  {
    title: 'Messages',
    items: [
      { label: 'Start writing, from anywhere', keys: [{ key: 'A–Z' }] },
      { label: 'Send', keys: [{ key: 'Enter' }] },
      { label: 'New line', keys: [{ key: 'Enter', shift: true }] },
      { label: 'Edit your last message', keys: [{ key: 'ArrowUp' }] },
      { label: 'Mark the channel read', keys: [{ key: 'Escape' }] },
      {
        label: 'Bold, italic, underline',
        keys: [
          { key: 'b', mod: true },
          { key: 'i', mod: true },
          { key: 'u', mod: true },
        ],
      },
    ],
  },
  {
    title: 'Voice',
    items: [
      { label: 'Mute or unmute', keys: [KEYS.mute] },
      { label: 'Deafen or undeafen', keys: [KEYS.deafen] },
    ],
  },
  {
    title: 'This list',
    items: [{ label: 'Show keyboard shortcuts', keys: [KEYS.help] }],
  },
]
