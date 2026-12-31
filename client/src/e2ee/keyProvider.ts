// SPDX-License-Identifier: AGPL-3.0-only
import { BaseKeyProvider, createKeyMaterialFromBuffer, type KeyInfo } from 'livekit-client'

/** LiveKit's key ring has 16 slots; epoch N uses slot N mod 16. */
export const KEYRING_SIZE = 16

/**
 * Hands each epoch's MLS voice key to LiveKit's E2EE. All members share one key
 * per epoch. Frames carry the slot number, so a receiver still holding the
 * previous key can decrypt frames sent just before a change.
 */
export class MlsKeyProvider extends BaseKeyProvider {
  constructor() {
    super({
      sharedKey: true,
      keyringSize: KEYRING_SIZE,
      // Keys come from MLS only: never ratchet or give up on our own.
      ratchetWindowSize: 0,
      failureTolerance: -1,
    })
  }

  #over = false

  async setEpochKey(key: Uint8Array, epoch: number) {
    if (this.#over) return
    const material = await createKeyMaterialFromBuffer(new Uint8Array(key).buffer)
    if (this.#over) return
    this.onSetEncryptionKey(material, undefined, epoch % KEYRING_SIZE)
  }

  /**
   * The call is over: lets go of its keys (ADR 0200). LiveKit can keep a room
   * that ended, and this with it, until the app closes.
   */
  forgetKeys() {
    this.#over = true
    for (const kept of this.getKeys() as Partial<KeyInfo>[]) delete kept.key
  }
}
