// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The game being played (ADR 0117). The desktop app looks every half minute:
 * the game Steam is running, else one of the user's own games among the
 * programs with a window open. Nothing is shared until the user says so: the
 * first game found asks once ("Show the game you play?"), and the answer is
 * kept on this device. Only the game's name ever reaches the server; the list
 * of programs stays here. With "no", the app does not look at all.
 */
import { useSyncExternalStore } from 'react'
import { setPlaying } from '../gateway/phoenixGateway'
import { desktopSteamGame, desktopWindowPrograms, isDesktop } from '../platform'

export type Share = 'yes' | 'no'

/** A game the user added: the program's file name and the name to show. */
export type GameEntry = { exe: string; name: string }

export type Program = { exe: string; title: string }

export type GamesState = {
  /** Unanswered until the first game is found. */
  share: Share | null
  games: GameEntry[]
  /** A game found while unanswered: the question shows. */
  asking: string | null
  /** The game shown to others now. */
  playing: string | null
}

const SHARE_KEY = 'nosilence.games.share'
const LIST_KEY = 'nosilence.games.list'
/** How often the desktop app looks. */
export const LOOK_MS = 30_000
/** The longest name the server keeps. */
export const NAME_MAX = 100

function load(): GamesState {
  let share: string | null = null
  let games: GameEntry[] = []
  try {
    share = localStorage.getItem(SHARE_KEY)
    const parsed: unknown = JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]')
    if (Array.isArray(parsed))
      games = parsed.filter(
        (g): g is GameEntry => typeof g?.exe === 'string' && typeof g?.name === 'string',
      )
  } catch {
    // A broken list: start again.
  }
  return {
    share: share === 'yes' || share === 'no' ? share : null,
    games,
    asking: null,
    playing: null,
  }
}

let state = load()
const listeners = new Set<() => void>()

function set(next: Partial<GamesState>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useGames = () => useSyncExternalStore(subscribe, () => state)

function show(game: string | null) {
  set({ playing: game })
  setPlaying(game)
}

/** A game was found (or none): asked about, shown, or let be. */
export function found(game: string | null) {
  if (state.share === 'no') return
  if (state.share === null) {
    // Ask once a game is found; the card stays until answered.
    if (game && !state.asking) set({ asking: game })
    return
  }
  if (game !== state.playing) show(game)
}

/** The user's answer, here or in Settings. */
export function setShare(share: Share) {
  keep(SHARE_KEY, share)
  const asked = state.asking
  set({ share, asking: null })
  if (share === 'no') show(null)
  else if (asked) show(asked)
}

function saveGames(games: GameEntry[]) {
  keep(LIST_KEY, JSON.stringify(games))
  set({ games })
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage refused: it holds until the app restarts.
  }
}

const sameExe = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Adds (or renames) one of the user's games. */
export function addGame(entry: GameEntry) {
  const name = entry.name.trim().slice(0, NAME_MAX)
  if (!name || !entry.exe) return
  saveGames([...state.games.filter((g) => !sameExe(g.exe, entry.exe)), { exe: entry.exe, name }])
}

export function removeGame(exe: string) {
  saveGames(state.games.filter((g) => !sameExe(g.exe, exe)))
}

/** The game among what runs now: Steam's first, else one of the user's. */
export function pick(steam: string | null, programs: Program[], games: GameEntry[]) {
  if (steam?.trim()) return steam.trim().slice(0, NAME_MAX)
  const mine = games.find((g) => programs.some((p) => sameExe(p.exe, g.exe)))
  return mine?.name ?? null
}

export type Detect = () => Promise<{ steam: string | null; programs: Program[] }>

const desktopDetect: Detect = async () => {
  const [steam, programs] = await Promise.all([
    desktopSteamGame().catch(() => null),
    desktopWindowPrograms().catch(() => []),
  ])
  return { steam, programs }
}

/**
 * Looks now and every half minute, on the desktop app only, while the user
 * has not said no. Returns a function that stops it.
 */
export function startGames(detect: Detect = desktopDetect, desktop = isDesktop): () => void {
  if (!desktop) return () => {}
  let stopped = false
  const look = async () => {
    if (state.share === 'no') return
    const { steam, programs } = await detect()
    if (!stopped) found(pick(steam, programs, state.games))
  }
  void look()
  const timer = window.setInterval(() => void look(), LOOK_MS)
  return () => {
    stopped = true
    window.clearInterval(timer)
    show(null)
  }
}

// Development builds only: the browser tests stand in for the desktop app.
if (import.meta.env.DEV)
  (window as unknown as { __nosilenceGames?: { found: typeof found } }).__nosilenceGames = {
    found,
  }

/** Tests only. */
export function resetGamesForTests() {
  localStorage.removeItem(SHARE_KEY)
  localStorage.removeItem(LIST_KEY)
  state = load()
  listeners.forEach((l) => l())
}
