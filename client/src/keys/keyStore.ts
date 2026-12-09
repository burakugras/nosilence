// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a device keeps the account's keys once the vault was opened (ADR 0029),
 * so the password is asked only when signing in. Signing out removes them.
 */
export type SavedKeys = {
  secret: Uint8Array
  publicKey: Uint8Array
  /** The call identity secret (ADR 0050), when this device has it. */
  identity?: Uint8Array
}

export type KeyStore = {
  get(userId: string): Promise<SavedKeys | undefined>
  put(userId: string, keys: SavedKeys): Promise<void>
  remove(userId: string): Promise<void>
}

const DB = 'nosilence-keys'
const STORE = 'account'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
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

/** The browser's (and the desktop WebView's) IndexedDB, per origin. */
export const indexedDbStore: KeyStore = {
  get: (userId) => run('readonly', (s) => s.get(userId) as IDBRequest<SavedKeys | undefined>),
  put: async (userId, keys) => {
    await run('readwrite', (s) => s.put(keys, userId))
  },
  remove: async (userId) => {
    await run('readwrite', (s) => s.delete(userId))
  },
}

/** Tests: keys kept in memory. */
export function memoryStore(): KeyStore {
  const saved = new Map<string, SavedKeys>()
  return {
    get: async (userId) => saved.get(userId),
    put: async (userId, keys) => void saved.set(userId, keys),
    remove: async (userId) => void saved.delete(userId),
  }
}
