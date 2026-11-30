// SPDX-License-Identifier: AGPL-3.0-only
import type { SoundName } from '../sounds/engine'

/** What the call's presence says of someone, for the stream sounds. */
export type StreamPresence = { id: string; sharing: boolean; watching: string | null }

/**
 * The sounds for a change in the call's people (ADR 0026): a stream started
 * or ended (anyone's, the user's own too), and, for the user while sharing,
 * someone starting to watch. Leaving the channel has its own sound already.
 */
export function streamSounds(
  before: StreamPresence[],
  after: StreamPresence[],
  me: string,
): SoundName[] {
  const was = new Map(before.map((p) => [p.id, p]))
  const sounds: SoundName[] = []
  for (const p of after) {
    const old = was.get(p.id)
    if (p.sharing && !old?.sharing) sounds.push('streamStart')
    if (!p.sharing && old?.sharing) sounds.push('streamStop')
  }
  const meNow = after.find((p) => p.id === me)
  if (meNow?.sharing) {
    const watchedBefore = new Set(before.filter((p) => p.watching === me).map((p) => p.id))
    if (after.some((p) => p.id !== me && p.watching === me && !watchedBefore.has(p.id)))
      sounds.push('viewer')
  }
  return [...new Set(sounds)]
}
