// SPDX-License-Identifier: AGPL-3.0-only
/** Where Alt+↑/↓ and the like lead (ADR 0054): plain choices over ordered lists. */

export type Step = 1 | -1

/** The next (or previous) id in a list, going round at either end. */
export function stepThrough(ids: string[], current: string | undefined, step: Step) {
  if (ids.length === 0) return undefined
  const at = current === undefined ? -1 : ids.indexOf(current)
  if (at === -1) return step === 1 ? ids[0] : ids[ids.length - 1]
  return ids[(at + step + ids.length) % ids.length]
}

/** The next (or previous) id with something unread, past the current one, going round. */
export function nextUnread(
  ids: string[],
  current: string | undefined,
  unread: (id: string) => boolean,
  step: Step,
) {
  let at = current === undefined ? -1 : ids.indexOf(current)
  // Not in the list: start just outside the end the search comes from.
  if (at === -1 && step === -1) at = ids.length
  for (let i = 1; i <= ids.length; i++) {
    const id = ids[(((at + step * i) % ids.length) + ids.length) % ids.length]
    if (id !== current && unread(id)) return id
  }
  return undefined
}
