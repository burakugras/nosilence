// SPDX-License-Identifier: AGPL-3.0-only
/** A question that got no answer, or a server's error, is asked again after these (ms, ADR 0185). */
let waits: readonly number[] = [400, 1500]
export const askAgainAfter = () => waits
/** Tests: most have no server, and would wait for one. */
export const askAgainForTests = (ms: number[]) => {
  waits = ms
}
