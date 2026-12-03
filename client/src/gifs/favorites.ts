// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Favorite GIFs (ADR 0042): kept on this device only, for each account, as
 * the GIF itself (not a link to a message's file, which its writer may
 * delete). Sending one uploads a new encrypted copy like any file. A GIF is
 * known by the hash of its bytes, so the same GIF is kept once.
 */
import { useSyncExternalStore } from 'react'

export type FavoriteGif = {
  /** SHA-256 of the bytes, hex. */
  id: string
  blob: Blob
  name: string
  width?: number
  height?: number
  added: number
  /** Files in messages that are this GIF (to show their star filled). */
  sources: string[]
}

export const MAX_FAVORITE_BYTES = 8 * 1024 * 1024
export const MAX_FAVORITES = 100

export type FavoritesBackend = {
  all(): Promise<FavoriteGif[]>
  put(f: FavoriteGif): Promise<void>
  remove(id: string): Promise<void>
}

const STORE = 'favorites'
const dbName = (userId: string) => `nosilence-gifs-${userId}`

function openDb(userId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(userId), 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** The browser's (and the desktop WebView's) IndexedDB, one database per account. */
export function indexedDbFavorites(userId: string): FavoritesBackend {
  const run = async <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await openDb(userId)
    try {
      return await new Promise<T>((resolve, reject) => {
        const req = act(db.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    } finally {
      db.close()
    }
  }
  return {
    all: () => run('readonly', (s) => s.getAll() as IDBRequest<FavoriteGif[]>),
    put: async (f) => void (await run('readwrite', (s) => s.put(f))),
    remove: async (id) => void (await run('readwrite', (s) => s.delete(id))),
  }
}

/** Tests: favorites kept in memory. */
export function memoryFavorites(): FavoritesBackend {
  const kept = new Map<string, FavoriteGif>()
  return {
    all: async () => [...kept.values()],
    put: async (f) => void kept.set(f.id, f),
    remove: async (id) => void kept.delete(id),
  }
}

let owner: string | undefined
let backend: FavoritesBackend | undefined
let list: FavoriteGif[] = []
const listeners = new Set<() => void>()

function show(next: FavoriteGif[]) {
  list = [...next].sort((a, b) => b.added - a.added)
  listeners.forEach((l) => l())
}

/** Loads the signed-in account's favorites (another account's are put away). */
export async function openFavoriteGifs(
  userId: string,
  from: FavoritesBackend = indexedDbFavorites(userId),
) {
  owner = userId
  backend = from
  show([])
  try {
    const all = await from.all()
    if (owner === userId) show(all)
  } catch {
    // No storage (a private window): favorites last only this page.
  }
}

/** Deletes an account's favorites from this device (the account was deleted). */
export function forgetFavoriteGifs(userId: string) {
  if (owner === userId) show([])
  try {
    indexedDB.deleteDatabase(dbName(userId))
  } catch {
    // Nothing kept.
  }
}

export const favoriteGifs = () => list

export const useFavoriteGifs = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, favoriteGifs)

/** The favorite that a message's file is, if it is one. */
export const favoriteOf = (attachmentId: string, all = list) =>
  all.find((f) => f.sources.includes(attachmentId))

/** Whether bytes are a GIF (by their start, not by what a file claims). */
export async function isGif(blob: Blob) {
  const start = new Uint8Array(await blob.slice(0, 6).arrayBuffer())
  const sig = String.fromCharCode(...start)
  return sig === 'GIF87a' || sig === 'GIF89a'
}

async function hashOf(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sizeOf(blob: Blob) {
  if (typeof createImageBitmap !== 'function') return {}
  try {
    const bitmap = await createImageBitmap(blob)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    return {}
  }
}

/** Adds a file that is this GIF; only the latest 50 are remembered. */
const withSource = (f: FavoriteGif, source: string) => ({
  ...f,
  sources: [...f.sources, source].slice(-50),
})

async function save(f: FavoriteGif) {
  show([...list.filter((x) => x.id !== f.id), f])
  await backend?.put(f).catch(() => undefined)
}

export type AddResult = 'added' | 'not-gif' | 'too-big' | 'full'

/** Keeps a GIF (from this device, or a message's file `source`). */
export async function addFavoriteGif(
  blob: Blob,
  { name = 'favorite.gif', source }: { name?: string; source?: string } = {},
): Promise<AddResult> {
  if (blob.size > MAX_FAVORITE_BYTES) return 'too-big'
  if (!(await isGif(blob))) return 'not-gif'
  const id = await hashOf(blob)
  const known = list.find((f) => f.id === id)
  if (known) {
    if (source && !known.sources.includes(source)) await save(withSource(known, source))
    return 'added'
  }
  if (list.length >= MAX_FAVORITES) return 'full'
  await save({
    id,
    blob: new Blob([blob], { type: 'image/gif' }),
    name: name.toLowerCase().endsWith('.gif') ? name : `${name}.gif`,
    ...(await sizeOf(blob)),
    added: Date.now(),
    sources: source ? [source] : [],
  })
  return 'added'
}

/** Remembers that a sent file is this favorite. */
export async function noteSent(id: string, attachmentId: string) {
  const f = list.find((x) => x.id === id)
  if (f && !f.sources.includes(attachmentId)) await save(withSource(f, attachmentId))
}

export async function removeFavoriteGif(id: string) {
  show(list.filter((f) => f.id !== id))
  await backend?.remove(id).catch(() => undefined)
}
