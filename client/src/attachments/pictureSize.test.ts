// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, expect, it, vi } from 'vitest'
import { encrypt, openWhileShown, prepare, refusedForGood } from './files'
import { drawable, pictureSize } from './pictureSize'

const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
const be = (n: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) => Math.floor(n / 256 ** (bytes - 1 - i)) % 256)
const le = (n: number, bytes: number) => be(n, bytes).reverse()
const zeros = (n: number) => Array<number>(n).fill(0)
const file = (...parts: number[][]) => new Uint8Array(parts.flat())

const png = (w: number, h: number) =>
  file([0x89], text('PNG\r\n'), [26, 10], be(13, 4), text('IHDR'), be(w, 4), be(h, 4), zeros(9))
const jpeg = (w: number, h: number, kind = 0xc0) =>
  file(
    [0xff, 0xd8, 0xff, 0xe1, 0, 6, 0xff, 0xc0, 1, 1], // camera data that looks like a frame
    [0xff, 0xff, 0xc4, 0, 3, 9],
    [0xff, kind, 0, 11, 8, ...be(h, 2), ...be(w, 2)],
    zeros(8),
  )
const gif = (screen: [number, number], frame: [number, number]) =>
  file(
    text('GIF89a'),
    [...le(screen[0], 2), ...le(screen[1], 2), 0x80, 0, 0],
    zeros(6),
    [0x21, 0xff, 3, 1, 2, 3, 0],
    [0x21, 0xf9, 4, 0, 0, 0, 0, 0],
    [0x2c, 0, 0, 0, 0, ...le(frame[0], 2), ...le(frame[1], 2), 0],
  )
const webp = (kind: string, rest: number[]) =>
  file(text('RIFF'), zeros(4), text('WEBP'), text(kind), zeros(4), rest, zeros(4))
const bmp = (w: number, h: number) =>
  file(text('BM'), zeros(12), le(40, 4), le(w, 4), le(h >>> 0, 4), zeros(8))
const ispe = (w: number, h: number) => file(be(20, 4), text('ispe'), zeros(4), be(w, 4), be(h, 4))
const avif = (...sizes: [number, number][]) =>
  file(
    be(24, 4),
    text('ftypavif'),
    zeros(4),
    text('mif1miaf'),
    ...sizes.map(([w, h]) => [...ispe(w, h)]),
    zeros(16),
  )

afterEach(() => vi.unstubAllGlobals())

it('reads the size each kind of picture says it has', () => {
  const of = (width: number, height: number) => ({ width, height })
  expect(pictureSize(png(300, 200))).toEqual(of(300, 200))
  expect(pictureSize(jpeg(300, 200))).toEqual(of(300, 200))
  expect(pictureSize(jpeg(300, 200, 0xc2))).toEqual(of(300, 200))
  expect(pictureSize(gif([300, 200], [300, 200]))).toEqual(of(300, 200))
  // A small screen with a huge first frame is drawn as large as the frame.
  expect(pictureSize(gif([1, 1], [60_000, 60_000]))).toEqual(of(60_000, 60_000))
  expect(pictureSize(webp('VP8X', [0, 0, 0, 0, ...le(299, 3), ...le(199, 3)]))).toEqual(
    of(300, 200),
  )
  expect(pictureSize(webp('VP8L', [0x2f, ...le(299 + 199 * 2 ** 14, 4)]))).toEqual(of(300, 200))
  expect(pictureSize(webp('VP8 ', [0, 0, 0, 0x9d, 1, 0x2a, ...le(300, 2), ...le(200, 2)]))).toEqual(
    of(300, 200),
  )
  expect(pictureSize(bmp(300, -200))).toEqual(of(300, 200))
  expect(pictureSize(avif([160, 160], [300, 200]))).toEqual(of(300, 200))
})

it('draws no picture that is huge, cut short, or none (ADR 0198)', () => {
  expect(drawable(png(5000, 5000))).toBe(true)
  expect(drawable(png(16_000, 16_000))).toBe(false)
  expect(drawable(jpeg(65_000, 65_000))).toBe(false)
  for (const odd of [
    new Uint8Array(),
    png(300, 200).slice(0, 18),
    jpeg(300, 200).slice(0, 12),
    file(text('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    file([0, 0, 1, 0, 1, 0]), // an icon, which may hold a PNG of any size
  ])
    expect(drawable(odd)).toBe(false)
})

const sealed = async (bytes: Uint8Array<ArrayBuffer>, type: string, id: string) => {
  const { cipher, key, iv } = await encrypt(bytes.buffer)
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(cipher)))
  return { id, name: 'a', type, size: bytes.length, key, iv, url: 'https://store/x' }
}

it('one from someone else is not opened, whatever its type says; other files are', async () => {
  URL.createObjectURL = () => 'blob:1'
  const huge = await sealed(png(16_000, 16_000), 'image/gif', 'huge')
  const problem = await openWhileShown(huge).link.catch((e: unknown) => e)
  // Not asked for again and again.
  expect(refusedForGood(problem)).toBe(true)
  const zip = await sealed(png(16_000, 16_000), 'application/zip', 'zip')
  await expect(openWhileShown(zip).link).resolves.toBe('blob:1')
})

it('one of the user goes as a file to save', async () => {
  const send = (bytes: Uint8Array<ArrayBuffer>) =>
    prepare(new File([bytes], 'a.gif', { type: 'image/gif' }))
  expect((await send(gif([300, 200], [300, 200]))).type).toBe('image/gif')
  expect((await send(gif([9000, 9000], [9000, 9000]))).type).toBe('application/octet-stream')
})
