// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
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

/**
 * True when the event is exactly these keys (no other modifier held). Chrome
 * filling in a saved name or password sends a "keydown" that has no key.
 */
export function pressed(e: KeyboardEvent, k: Keys) {
  const mod = isMac ? e.metaKey : e.ctrlKey
  const other = isMac ? e.ctrlKey : e.metaKey
  return (
    e.key?.toLowerCase() === k.key.toLowerCase() &&
    mod === !!k.mod &&
    e.altKey === !!k.alt &&
    e.shiftKey === !!k.shift &&
    !other
  )
}

export const KEYS = {
  help: { key: '/', mod: true },
  // The app's help, what it can do (ADR 0137).
  guide: { key: 'F1' },
  // The call's last 30 seconds as a file (ADR 0138).
  clip: { key: 's', mod: true, shift: true },
  mute: { key: 'm', mod: true, shift: true },
  deafen: { key: 'd', mod: true, shift: true },
  previousChannel: { key: 'ArrowUp', alt: true },
  nextChannel: { key: 'ArrowDown', alt: true },
  previousUnread: { key: 'ArrowUp', alt: true, shift: true },
  nextUnread: { key: 'ArrowDown', alt: true, shift: true },
  previousCommunity: { key: 'ArrowUp', mod: true, alt: true },
  nextCommunity: { key: 'ArrowDown', mod: true, alt: true },
  // The page's areas (ADR 0086).
  nextRegion: { key: 'F6' },
  previousRegion: { key: 'F6', shift: true },
} satisfies Record<string, Keys>

const NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
}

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

/** What the help lists, in groups, in the language now shown. */
export const helpGroups = (): { title: string; items: { label: string; keys: Keys[] }[] }[] => [
  {
    title: t('shortcuts.group_moving'),
    items: [
      { label: t('shortcuts.quickSwitcher'), keys: [{ key: 'k', mod: true }] },
      { label: t('shortcuts.channel'), keys: [KEYS.previousChannel, KEYS.nextChannel] },
      { label: t('shortcuts.unreadChannel'), keys: [KEYS.previousUnread, KEYS.nextUnread] },
      { label: t('shortcuts.community'), keys: [KEYS.previousCommunity, KEYS.nextCommunity] },
      { label: t('shortcuts.area'), keys: [KEYS.nextRegion, KEYS.previousRegion] },
    ],
  },
  {
    title: t('shortcuts.group_messages'),
    items: [
      { label: t('shortcuts.startWriting'), keys: [{ key: 'A–Z' }] },
      { label: t('shortcuts.send'), keys: [{ key: 'Enter' }] },
      { label: t('shortcuts.newLine'), keys: [{ key: 'Enter', shift: true }] },
      { label: t('shortcuts.editLast'), keys: [{ key: 'ArrowUp' }] },
      { label: t('shortcuts.markRead'), keys: [{ key: 'Escape' }] },
      {
        label: t('shortcuts.formatting'),
        keys: [
          { key: 'b', mod: true },
          { key: 'i', mod: true },
          { key: 'u', mod: true },
        ],
      },
    ],
  },
  {
    title: t('shortcuts.group_inMessages'),
    items: [
      { label: t('shortcuts.messageMove'), keys: [{ key: 'ArrowUp' }, { key: 'ArrowDown' }] },
      { label: t('shortcuts.messageReply'), keys: [{ key: 'r' }] },
      { label: t('shortcuts.messageEdit'), keys: [{ key: 'e' }] },
      { label: t('shortcuts.messageTools'), keys: [{ key: 'Enter' }] },
      { label: t('shortcuts.backToBox'), keys: [{ key: 'Escape' }] },
    ],
  },
  {
    title: t('shortcuts.group_inLists'),
    items: [
      { label: t('shortcuts.listMove'), keys: [{ key: 'ArrowUp' }, { key: 'ArrowDown' }] },
      { label: t('shortcuts.listEnds'), keys: [{ key: 'Home' }, { key: 'End' }] },
      { label: t('shortcuts.listInside'), keys: [{ key: 'ArrowLeft' }, { key: 'ArrowRight' }] },
      {
        label: t('shortcuts.pinMove'),
        keys: [
          { key: 'ArrowUp', shift: true },
          { key: 'ArrowDown', shift: true },
        ],
      },
    ],
  },
  {
    title: t('shortcuts.group_voice'),
    items: [
      { label: t('shortcuts.mute'), keys: [KEYS.mute] },
      { label: t('shortcuts.deafen'), keys: [KEYS.deafen] },
      { label: t('shortcuts.clip'), keys: [KEYS.clip] },
    ],
  },
  {
    title: t('shortcuts.group_list'),
    items: [
      { label: t('shortcuts.showShortcuts'), keys: [KEYS.help] },
      { label: t('shortcuts.showHelp'), keys: [KEYS.guide] },
    ],
  },
]
