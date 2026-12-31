// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  encrypt,
  forgetFiles,
  KEPT_BYTES,
  open,
  openWhileShown,
  type AttachmentMeta,
} from './files'

const revoked: string[] = []
let made = 0
let bytes: ArrayBuffer
let base: Pick<AttachmentMeta, 'key' | 'iv'>

beforeEach(async () => {
  revoked.length = 0
  const sealed = await encrypt(new Uint8Array([1, 2, 3]).buffer)
  bytes = sealed.cipher
  base = { key: sealed.key, iv: sealed.iv }
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(bytes)))
  URL.createObjectURL = () => `blob:${++made}`
  URL.revokeObjectURL = (link) => void revoked.push(link)
})
afterEach(() => vi.unstubAllGlobals())

let n = 0
const file = (size: number): AttachmentMeta => ({
  id: `f${++n}`,
  name: 'a',
  type: 'application/pdf',
  size,
  url: 'https://store/x',
  ...base,
})
const settle = () => new Promise((r) => setTimeout(r, 0))

it('of files no longer shown the oldest go past the limit; one on screen or a sticker stays (ADR 0193)', async () => {
  const half = KEPT_BYTES / 2
  const [first, second, third, shown, sticker] = [half, half, half, half, half].map(file)
  const onScreen = await openWhileShown(shown).link
  const forGood = await open(sticker)
  const links: string[] = []
  for (const f of [first, second, third]) {
    const o = openWhileShown(f)
    links.push(await o.link)
    o.release()
    o.release()
  }
  await settle()
  expect(revoked).toEqual([links[0]])
  // Opened again it is another link; the kept one is the same.
  expect(await openWhileShown(first).link).not.toBe(links[0])
  expect(await openWhileShown(third).link).toBe(links[2])
  expect(revoked).not.toContain(onScreen)
  expect(revoked).not.toContain(forGood)
})

it("another key under a file's id is another file (ADR 0204)", async () => {
  const f = file(3)
  const link = await openWhileShown(f).link
  const other = await encrypt(new Uint8Array([9]).buffer)
  bytes = other.cipher
  const theirs = { ...f, key: other.key, iv: other.iv }
  expect(await openWhileShown(theirs).link).not.toBe(link)
  expect(await openWhileShown(f).link).toBe(link)
  forgetFiles([f.id])
  await settle()
  expect(revoked).toHaveLength(2)
})

it('the file of a deleted message goes at once', async () => {
  const f = file(3)
  const link = await openWhileShown(f).link
  forgetFiles([f.id, 'unknown'])
  await settle()
  expect(revoked).toEqual([link])
})
