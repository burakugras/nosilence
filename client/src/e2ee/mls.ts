// SPDX-License-Identifier: AGPL-3.0-only
import type { MlsGroup } from './session'
import { loadWasm } from './wasm'

/**
 * Loads the MLS WebAssembly module. It is part of the lazily loaded voice code,
 * so pages without voice never fetch it before sign-in needs it.
 */
export async function loadMls(): Promise<(identity: string) => MlsGroup> {
  const { VoiceGroup } = await loadWasm()
  return (identity) => new VoiceGroup(identity)
}
