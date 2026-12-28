// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dark or light (ADR 0016): follows the system by default; and a colour
 * (ADR 0055): violet by default, or ocean, matcha, peach or graphite (ADR 0085), each with a light
 * and a dark version. Both choices are kept on this device and applied as
 * data-theme and data-tone on <html>, which the tokens in index.css read.
 * The size of the text and how close messages sit (ADR 0158) work the same
 * way, as data-text and data-messages.
 */
import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'system' | 'dark' | 'light'

const KEY = 'nosilence.theme'
const TONE_KEY = 'nosilence.tone'

export const TONES = ['violet', 'ocean', 'matcha', 'peach', 'graphite'] as const
export type Tone = (typeof TONES)[number]

const TEXT_KEY = 'nosilence.text'
const MESSAGES_KEY = 'nosilence.messages'

export const TEXT_SIZES = ['small', 'normal', 'large', 'larger'] as const
export type TextSize = (typeof TEXT_SIZES)[number]
export const MESSAGE_LAYOUTS = ['roomy', 'compact'] as const
export type MessageLayout = (typeof MESSAGE_LAYOUTS)[number]

const listeners = new Set<() => void>()

/** A stored choice, if it is still one of `known`; else `usual`. */
function readOne<T extends string>(key: string, known: readonly T[], usual: T): T {
  try {
    return known.find((k) => k === localStorage.getItem(key)) ?? usual
  } catch {
    return usual
  }
}

let textSize = readOne(TEXT_KEY, TEXT_SIZES, 'normal')
let messageLayout = readOne(MESSAGES_KEY, MESSAGE_LAYOUTS, 'roomy')

function read(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'dark' || value === 'light' ? value : 'system'
  } catch {
    return 'system'
  }
}

let choice: ThemeChoice = read()

function readTone(): Tone {
  try {
    const value = localStorage.getItem(TONE_KEY)
    return (TONES as readonly string[]).includes(value ?? '') ? (value as Tone) : 'violet'
  } catch {
    return 'violet'
  }
}

let tone: Tone = readTone()

const systemQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : undefined

export function appliedTheme(value: ThemeChoice = choice): 'dark' | 'light' {
  if (value === 'system') return systemQuery()?.matches === false ? 'light' : 'dark'
  return value
}

/**
 * A laptop's screen, by the screen and not the window: a window made smaller
 * on a large screen keeps its text (ADR 0179).
 */
const onLaptop = () =>
  typeof window !== 'undefined' && window.screen?.width >= 1000 && window.screen.height <= 900

function apply() {
  document.documentElement.toggleAttribute('data-laptop', onLaptop())
  document.documentElement.dataset.theme = appliedTheme()
  // Violet is the tokens' own; the others override them.
  if (tone === 'violet') delete document.documentElement.dataset.tone
  else document.documentElement.dataset.tone = tone
  document.documentElement.dataset.text = textSize
  document.documentElement.dataset.messages = messageLayout
}

export function setThemeChoice(value: ThemeChoice) {
  choice = value
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // Not stored: still applies until the app restarts.
  }
  apply()
  listeners.forEach((l) => l())
}

/** Call once at start: applies the theme and follows system changes. */
export function startTheme() {
  apply()
  // Taken over to another screen, the window changes size as well.
  window.addEventListener('resize', () =>
    document.documentElement.toggleAttribute('data-laptop', onLaptop()),
  )
  systemQuery()?.addEventListener?.('change', () => {
    if (choice === 'system') apply()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useThemeChoice = () => useSyncExternalStore(subscribe, () => choice)

export function setTone(value: Tone) {
  tone = value
  try {
    localStorage.setItem(TONE_KEY, value)
  } catch {
    // Not stored: still applies until the app restarts.
  }
  apply()
  listeners.forEach((l) => l())
}

export const useTone = () => useSyncExternalStore(subscribe, () => tone)

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Not stored: still applies until the app restarts.
  }
  apply()
  listeners.forEach((l) => l())
}

export function setTextSize(value: TextSize) {
  textSize = value
  store(TEXT_KEY, value)
}

export const useTextSize = () => useSyncExternalStore(subscribe, () => textSize)

export function setMessageLayout(value: MessageLayout) {
  messageLayout = value
  store(MESSAGES_KEY, value)
}

export const useMessageLayout = () => useSyncExternalStore(subscribe, () => messageLayout)
