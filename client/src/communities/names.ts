// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The display names the app has seen, by username (ADR 0076): a one-line
 * preview (inbox, pins, a reply's quote, search, notifications) shows
 * "@Ayşe" as the message itself does, not "@ayse_92". Filled from the lists
 * the app loads anyway: members, friends and the signed-in user.
 */
const known = new Map<string, string>()

type Named = { username?: string | null; display_name: string }

export function rememberNames(people: readonly Named[]) {
  for (const p of people) if (p.username) known.set(p.username.toLowerCase(), p.display_name)
}

/** "@username" written as "@Display name" where the name is known. */
export function withNames(text: string): string {
  if (known.size === 0 || !text.includes('@')) return text
  // The same words a message highlights (splitMentions): after a space or at
  // the start, the whole run of username characters.
  return text.replace(/(^|\s)@([a-z0-9_.]+)/gi, (all, before: string, username: string) => {
    const shown = known.get(username.toLowerCase())
    return shown ? `${before}@${shown}` : all
  })
}

/** For tests. */
export function forgetNames() {
  known.clear()
}
