// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * A community's stickers (ADR 0065), kept like its emoji (ADR 0038): the
 * picture encrypted with a new key and put in the store; its name and that
 * key sealed with the community's key. The server sees only an id and a size.
 *
 * A still picture is drawn again as a PNG at most 320 px on a side (which
 * drops whatever else the file carried). A moving one (GIF, animated PNG or
 * WebP) is kept as it is, to keep moving. A sticker is sent as a message of
 * its own: its id inside the sealed message.
 */
import { useEffect, useSyncExternalStore } from 'react'
import {
  createStickerUpload,
  deleteSticker,
  finishSticker,
  listStickers,
  type WireSticker,
} from '../api/stickers'
import { encrypt, putInStore, type AttachmentMeta } from '../attachments/files'
import { openSealed, sealMessage } from '../keys/sealedMessages'

export type Sticker = { id: string; name: string; file: AttachmentMeta }

const SIDE = 320
/** The server's limit for the encrypted picture is 512 KB and 16 bytes. */
export const MAX_STICKER_BYTES = 512 * 1024
export const MAX_NAME = 40

const place = (communityId: string) => ({ kind: 'community' as const, id: communityId })
const where = (id: string) => `sticker:${id}`

/** "party-parrot.gif" becomes "party parrot": the sticker's name, shown on pointing. */
export const stickerName = (raw: string) =>
  raw
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)

export const nameProblem = (name: string) =>
  name.trim() ? undefined : t('communities.giveTheStickerAName')

export { moves } from './stickerContext'

// ---- The store: each community's stickers, opened, shared by every screen ----

type Entry = { list: Sticker[]; max: number; loaded: boolean; failed?: boolean }
const EMPTY: Entry = { list: [], max: 30, loaded: false }
const entries = new Map<string, Entry>()
const loading = new Map<string, number>()
let loads = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

async function open(communityId: string, wire: WireSticker): Promise<Sticker | null> {
  const sealed = await openSealed(place(communityId), where(wire.id), wire)
  const file = sealed?.files[0]
  if (!sealed || !file || !sealed.text.trim()) return null
  return { id: wire.id, name: sealed.text.slice(0, MAX_NAME), file: { ...file, url: wire.url } }
}

/** Loads (again) the community's stickers: on opening it, and when they change. */
export function reloadStickers(communityId: string): Promise<void> {
  const run = ++loads
  loading.set(communityId, run)
  return (async () => {
    const { stickers, max } = await listStickers(communityId)
    const opened = await Promise.all(stickers.map((w) => open(communityId, w).catch(() => null)))
    // Only the latest load counts (several can overlap).
    if (loading.get(communityId) !== run) return
    entries.set(communityId, {
      list: opened.filter((s): s is Sticker => !!s),
      max,
      loaded: true,
    })
    notify()
  })().catch(() => {
    if (loading.get(communityId) !== run) return
    // To be asked for again; what was here before stays (ADR 0210).
    loading.delete(communityId)
    const before = entries.get(communityId) ?? EMPTY
    if (!before.loaded) entries.set(communityId, { ...before, failed: true })
    notify()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The community's stickers (empty until loaded; loaded the first time asked). */
export function useStickers(communityId: string | undefined): Entry {
  const entry = useSyncExternalStore(subscribe, () =>
    communityId ? (entries.get(communityId) ?? EMPTY) : EMPTY,
  )
  useEffect(() => {
    if (communityId && !entries.get(communityId)?.loaded && !loading.has(communityId))
      void reloadStickers(communityId)
  }, [communityId])
  return entry
}

// ---- Adding, renaming, deleting (owner and moderators) ----

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to))

/** True for an animated PNG (an `acTL` chunk) or WebP (an `ANIM` chunk). */
export function isAnimated(type: string, bytes: Uint8Array) {
  if (type === 'image/png') {
    // Chunks after the 8-byte signature: length, name, data, check.
    for (let at = 8; at + 8 <= bytes.length;) {
      const length =
        (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]
      const name = ascii(bytes, at + 4, at + 8)
      if (name === 'acTL') return true
      if (name === 'IDAT' || length < 0) return false
      at += 12 + length
    }
    return false
  }
  if (type === 'image/webp') {
    for (let at = 12; at + 8 <= bytes.length;) {
      const name = ascii(bytes, at, at + 4)
      if (name === 'ANIM') return true
      const length =
        bytes[at + 4] | (bytes[at + 5] << 8) | (bytes[at + 6] << 16) | (bytes[at + 7] << 24)
      if (length < 0) return false
      at += 8 + length + (length % 2)
    }
  }
  return false
}

/** The picture as the app keeps it: still ones drawn again, moving ones as they are. */
async function prepare(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const bitmap = await createImageBitmap(file)
  const width = bitmap.width
  const height = bitmap.height
  if (file.type === 'image/gif' || isAnimated(file.type, bytes)) {
    bitmap.close()
    return { blob: new Blob([bytes], { type: file.type }), width, height, animated: true }
  }
  const scale = Math.min(1, SIDE / width, SIDE / height)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error(t('communities.pictureCannotBeUsed'))
  return { blob, width: w, height: h, animated: false }
}

async function seal(communityId: string, id: string, name: string, file: AttachmentMeta) {
  const { ciphertext, key_version } = await sealMessage(place(communityId), where(id), name, [file])
  return { ciphertext, key_version }
}

export async function addSticker(communityId: string, picture: File, name: string) {
  let prepared: Awaited<ReturnType<typeof prepare>>
  try {
    prepared = await prepare(picture)
  } catch {
    throw new Error(t('communities.notAPicture'))
  }
  if (prepared.blob.size > MAX_STICKER_BYTES)
    throw new Error(
      prepared.animated
        ? t('communities.movingStickerTooBig')
        : t('communities.pictureTooDetailed'),
    )
  const plain = await prepared.blob.arrayBuffer()
  const { cipher, key, iv } = await encrypt(plain)
  const { id, upload_url } = await createStickerUpload(communityId, cipher.byteLength)
  await putInStore(upload_url, cipher)
  const type = prepared.animated ? picture.type : 'image/png'
  const file: AttachmentMeta = {
    id,
    name: `sticker.${type.split('/')[1]}`,
    type,
    size: plain.byteLength,
    key,
    iv,
    width: prepared.width,
    height: prepared.height,
    ...(prepared.animated && type !== 'image/gif' ? { animated: true } : {}),
  }
  await finishSticker(communityId, id, await seal(communityId, id, name.trim(), file))
  await reloadStickers(communityId)
}

export async function renameSticker(communityId: string, sticker: Sticker, name: string) {
  const { url: _url, ...file } = sticker.file
  await finishSticker(
    communityId,
    sticker.id,
    await seal(communityId, sticker.id, name.trim(), file),
  )
  await reloadStickers(communityId)
}

export async function removeSticker(communityId: string, sticker: Sticker) {
  await deleteSticker(communityId, sticker.id)
  await reloadStickers(communityId)
}
