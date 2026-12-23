// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The reactions the user added last, kept on this device (ADR 0119): they
 * lead the quick reactions, the common ones fill the rest.
 */
import { QUICK_REACTIONS } from './reactions'

const STORAGE_KEY = 'nosilence.recentReactions'
/** Kept: more than shown, so a community emoji not usable here leaves room. */
const KEPT = 24

function read(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((e): e is string => typeof e === 'string') : []
  } catch {
    return []
  }
}

/** The user added `emoji` as a reaction: it goes first. */
export function rememberReaction(emoji: string) {
  const list = [emoji, ...read().filter((e) => e !== emoji)].slice(0, KEPT)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // Storage refused: the quick reactions stay as they were.
  }
}

/**
 * The quick reactions: the recent ones that `usable` allows (a community
 * emoji only where it belongs), then the common ones, as many as those.
 */
export function quickReactions(usable: (emoji: string) => boolean) {
  const shown: string[] = []
  for (const e of [...read().filter(usable), ...QUICK_REACTIONS])
    if (!shown.includes(e)) shown.push(e)
  return shown.slice(0, QUICK_REACTIONS.length)
}
