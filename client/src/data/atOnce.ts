// SPDX-License-Identifier: AGPL-3.0-only

/** One thing whose choice is on its way: what was last saved, and who chose last. */
type Going = { held: unknown; last: object; turn: Promise<unknown> }
const going = new Map<string, Going>()

/**
 * A choice shown at once and saved after that (ADR 0216): a reaction, a vote,
 * a saved message. Those about one thing (`key`) are sent one after the other,
 * so the last one chosen is the last one saved.
 *
 * One that fails goes back to what was last saved. What the screen showed
 * before the press would not do: that may be a choice which fails as well. And
 * a later choice, still on its way, stays on the screen. Rejects as `save` does.
 */
export async function atOnce<V>(
  key: string,
  {
    from,
    to,
    show,
    save,
  }: { from: V; to: V; show: (value: V) => void; save: () => Promise<unknown> },
): Promise<void> {
  const mine = {}
  const before = going.get(key)
  const now: Going = before ?? { held: from, last: mine, turn: Promise.resolve() }
  now.last = mine
  going.set(key, now)
  show(to)
  const saving = before ? now.turn.then(save) : save()
  now.turn = saving.catch(() => undefined)
  try {
    await saving
    now.held = to
  } catch (e) {
    if (now.last === mine) show(now.held as V)
    throw e
  } finally {
    if (now.last === mine) going.delete(key)
  }
}
