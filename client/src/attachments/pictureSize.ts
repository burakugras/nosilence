// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How large a picture is once drawn, read from the start of the file without
 * drawing it (ADR 0198). A file of 30 KB can say it is 16,000 pixels wide and
 * high, and takes a gigabyte of memory the moment it is shown: whoever may
 * write to a channel could bring down the app of everyone who opens it.
 */

/** 5000 × 5000; what the app itself sends is at most 2048 on a side. */
export const MAX_PIXELS = 25_000_000

type Size = { width: number; height: number }

/** The size of a PNG, JPEG, GIF, WebP, BMP or AVIF; null for anything else. */
export function pictureSize(bytes: Uint8Array): Size | null {
  try {
    return read(bytes)
  } catch {
    // Ends before its size (RangeError): no browser draws it either.
    return null
  }
}

/** Whether a picture may be drawn: of a kind known here, and not too large. */
export function drawable(bytes: Uint8Array) {
  const size = pictureSize(bytes)
  return !!size && size.width * size.height <= MAX_PIXELS
}

const name = (b: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...b.subarray(at, at + length))

function read(b: Uint8Array): Size | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (name(b, 1, 3) === 'PNG') return { width: v.getUint32(16), height: v.getUint32(20) }
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg(v)
  if (name(b, 0, 4) === 'GIF8') return gif(v)
  if (name(b, 0, 4) === 'RIFF' && name(b, 8, 4) === 'WEBP') return webp(b, v)
  if (name(b, 0, 2) === 'BM') return bmp(v)
  if (name(b, 4, 4) === 'ftyp') return avif(b, v)
  return null
}

/** Segments, each with its length, up to the one that starts the picture. */
function jpeg(v: DataView): Size | null {
  let at = 2
  for (;;) {
    while (v.getUint8(at) !== 0xff) at++
    while (v.getUint8(at) === 0xff) at++
    const kind = v.getUint8(at++)
    // Start of frame: C0-CF, but for three tables of other things.
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind))
      return { height: v.getUint16(at + 3), width: v.getUint16(at + 5) }
    // The picture itself, or its end, without a size before it.
    if (kind === 0xda || kind === 0xd9) return null
    if (kind !== 0x01 && !(kind >= 0xd0 && kind <= 0xd7)) at += v.getUint16(at)
  }
}

/** Its screen, or its first frame: browsers grow the screen to fit that. */
function gif(v: DataView): Size | null {
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let width = v.getUint16(6, true)
  let height = v.getUint16(8, true)
  let at = 13 + table(v.getUint8(10))
  // Extensions: a kind, then blocks, each with its length, up to an empty one.
  while (v.getUint8(at) === 0x21) {
    at += 2
    while (v.getUint8(at) !== 0) at += v.getUint8(at) + 1
    at++
  }
  if (v.getUint8(at) !== 0x2c) return null
  width = Math.max(width, v.getUint16(at + 1, true) + v.getUint16(at + 5, true))
  height = Math.max(height, v.getUint16(at + 3, true) + v.getUint16(at + 7, true))
  return { width, height }
}

function webp(b: Uint8Array, v: DataView): Size | null {
  const kind = name(b, 12, 4)
  if (kind === 'VP8X') {
    const three = (at: number) => v.getUint16(at, true) + (v.getUint8(at + 2) << 16) + 1
    return { width: three(24), height: three(27) }
  }
  if (kind === 'VP8L') {
    const bits = v.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (kind === 'VP8 ')
    return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }
  return null
}

function bmp(v: DataView): Size | null {
  if (v.getUint32(14, true) === 12)
    return { width: v.getUint16(18, true), height: v.getUint16(20, true) }
  // A height below zero: its rows go from the top down.
  return { width: Math.abs(v.getInt32(18, true)), height: Math.abs(v.getInt32(22, true)) }
}

/** The largest of its pictures (`ispe` boxes, near the start). */
function avif(b: Uint8Array, v: DataView): Size | null {
  if (!/avif|avis/.test(name(b, 8, Math.min(v.getUint32(0), 64) - 8))) return null
  let found: Size | null = null
  const end = Math.min(b.length - 16, 256 * 1024)
  for (let at = 0; at < end; at++) {
    if (b[at] !== 0x69 || name(b, at, 4) !== 'ispe') continue
    const size = { width: v.getUint32(at + 8), height: v.getUint32(at + 12) }
    if (!found || size.width * size.height > found.width * found.height) found = size
  }
  return found
}
