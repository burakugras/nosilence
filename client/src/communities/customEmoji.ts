// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * A community's own emoji (ADR 0038). The picture is drawn again on the
 * device as a 128 px PNG (which drops whatever else the file carried),
 * encrypted with a new key and put in the store; its name and that key are
 * sealed with the community's key. The server sees only an id and a size.
 *
 * In a message an emoji is `<:name:id>` (inside the sealed text); the composer
 * shows and takes `:name:`. As a reaction it is `c:id`.
 */
import { useEffect, useSyncExternalStore } from 'react'
import {
  createEmojiUpload,
  deleteEmoji,
  finishEmoji,
  listEmoji,
  type WireEmoji,
} from '../api/emoji'
import { encrypt, putInStore, type AttachmentMeta } from '../attachments/files'
import { openSealed, sealMessage } from '../keys/sealedMessages'

export type CustomEmoji = { id: string; name: string; file: AttachmentMeta }

export const EMOJI_NAME = /^[a-z0-9_]{2,32}$/
const SIDE = 128
/** The server's limit for the encrypted picture is 64 KB and 16 bytes. */
const MAX_BYTES = 64 * 1024

const place = (communityId: string) => ({ kind: 'community' as const, id: communityId })
const where = (id: string) => `emoji:${id}`

/** "Party Parrot!.png" becomes "party_parrot": what can be typed between colons. */
export const emojiName = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)

/** Why a name cannot be used, if it cannot. */
export function nameProblem(name: string, others: CustomEmoji[], self?: string) {
  if (!EMOJI_NAME.test(name)) return t('communities.use232LettersA')
  if (others.some((e) => e.name === name && e.id !== self))
    return t('communities.isAlreadyTaken', { name })
  return undefined
}

// ---- The store: each community's emoji, opened, shared by every screen ----

type Entry = { list: CustomEmoji[]; max: number; loaded: boolean; failed?: boolean }
const EMPTY: Entry = { list: [], max: 50, loaded: false }
const entries = new Map<string, Entry>()
const loading = new Map<string, number>()
let loads = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

async function open(communityId: string, wire: WireEmoji): Promise<CustomEmoji | null> {
  const sealed = await openSealed(place(communityId), where(wire.id), wire)
  const file = sealed?.files[0]
  if (!sealed || !file || !EMOJI_NAME.test(sealed.text)) return null
  return { id: wire.id, name: sealed.text, file: { ...file, url: wire.url } }
}

/** Loads (again) the community's emoji: on opening it, and when they change. */
export function reloadCustomEmoji(communityId: string): Promise<void> {
  const run = ++loads
  loading.set(communityId, run)
  return (async () => {
    const { emoji, max } = await listEmoji(communityId)
    const opened = await Promise.all(emoji.map((w) => open(communityId, w).catch(() => null)))
    // Only the latest load counts (several can overlap).
    if (loading.get(communityId) !== run) return
    entries.set(communityId, {
      list: opened.filter((e): e is CustomEmoji => !!e),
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

/** The community's emoji (empty until loaded; loaded the first time asked). */
export function useCustomEmoji(communityId: string | undefined): Entry {
  const entry = useSyncExternalStore(subscribe, () =>
    communityId ? (entries.get(communityId) ?? EMPTY) : EMPTY,
  )
  useEffect(() => {
    if (communityId && !entries.get(communityId)?.loaded && !loading.has(communityId))
      void reloadCustomEmoji(communityId)
  }, [communityId])
  return entry
}

// ---- Adding, renaming, deleting (owner and moderators) ----

/** The picture as the app keeps it: a 128 px PNG, the whole picture inside. */
async function draw(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(SIDE / bitmap.width, SIDE / bitmap.height)
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = SIDE
  canvas.height = SIDE
  canvas.getContext('2d')!.drawImage(bitmap, (SIDE - w) / 2, (SIDE - h) / 2, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error(t('communities.pictureCannotBeUsed'))
  return blob
}

async function seal(communityId: string, id: string, name: string, file: AttachmentMeta) {
  const { ciphertext, key_version } = await sealMessage(place(communityId), where(id), name, [file])
  return { ciphertext, key_version }
}

export async function addCustomEmoji(communityId: string, picture: File, name: string) {
  let png: Blob
  try {
    png = await draw(picture)
  } catch {
    throw new Error(t('communities.notAPicture'))
  }
  if (png.size > MAX_BYTES) throw new Error(t('communities.pictureTooDetailed'))
  const plain = await png.arrayBuffer()
  const { cipher, key, iv } = await encrypt(plain)
  const { id, upload_url } = await createEmojiUpload(communityId, cipher.byteLength)
  await putInStore(upload_url, cipher)
  const file: AttachmentMeta = {
    id,
    name: `${name}.png`,
    type: 'image/png',
    size: plain.byteLength,
    key,
    iv,
    width: SIDE,
    height: SIDE,
  }
  await finishEmoji(communityId, id, await seal(communityId, id, name, file))
  await reloadCustomEmoji(communityId)
}

export async function renameCustomEmoji(communityId: string, emoji: CustomEmoji, name: string) {
  const { url: _url, ...file } = emoji.file
  await finishEmoji(communityId, emoji.id, await seal(communityId, emoji.id, name, file))
  await reloadCustomEmoji(communityId)
}

export async function removeCustomEmoji(communityId: string, emoji: CustomEmoji) {
  await deleteEmoji(communityId, emoji.id)
  await reloadCustomEmoji(communityId)
}
