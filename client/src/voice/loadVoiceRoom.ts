// SPDX-License-Identifier: AGPL-3.0-only
import type { VoiceRoom } from './VoiceRoom'

/** Between tries, ms: a connection gone for a moment is back by then. */
const WAITS = [500, 2000]

/** The call's code, asked for again when it did not come (ADR 0183). */
export async function loadVoiceRoom(
  load: () => Promise<{ VoiceRoom: typeof VoiceRoom }>,
): Promise<{ default: typeof VoiceRoom }> {
  for (const wait of WAITS) {
    try {
      return { default: (await load()).VoiceRoom }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return { default: (await load()).VoiceRoom }
}
