// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Clips (ADR 0138): the call's sound, mixed to one channel, handed to the
 * page in pieces of 4096 samples, which keeps the last 30 seconds.
 */
class ClipTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.piece = new Float32Array(4096)
    this.at = 0
  }

  process(inputs) {
    const channels = inputs[0]
    const frames = channels && channels.length ? channels[0].length : 128
    for (let i = 0; i < frames; i++) {
      let sum = 0
      if (channels) for (const c of channels) sum += c[i]
      this.piece[this.at++] = channels && channels.length ? sum / channels.length : 0
      if (this.at === this.piece.length) {
        this.port.postMessage(this.piece, [this.piece.buffer])
        this.piece = new Float32Array(4096)
        this.at = 0
      }
    }
    return true
  }
}

registerProcessor('nosilence-clip-tap', ClipTap)
