// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { argon2Sync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../api/accounts'
import type { StoredKeys } from '../api/keys'
import { derivePasswordKeys, initSync } from '../e2ee/mls-pkg/nosilence_mls.js'
import {
  accountKeys,
  afterPasswordSignIn,
  checkKeys,
  createWithMessagePassword,
  forgetKeys,
  resetAccountKeysForTests,
  startOver,
  unlock,
  WrongSecret,
} from './accountKeys'
import { memoryStore } from './keyStore'
import { newSalt, passwordKeys } from './passwordKeys'

// The server's copy of the keys, as /api/me/keys keeps it.
let server: StoredKeys | null = null
vi.mock('../api/keys', () => ({
  myKeys: () => Promise.resolve(server),
  saveMyKeys: (keys: StoredKeys, replace: boolean) => {
    if (server && !replace) return Promise.reject(new Error('conflict'))
    server = keys
    return Promise.resolve(keys)
  },
}))

// Real Argon2id and AES-GCM (the WebAssembly module built from client/mls).
beforeAll(() => {
  initSync({
    module: readFileSync(new URL('../e2ee/mls-pkg/nosilence_mls_bg.wasm', import.meta.url)),
  })
})

/** A new device: nothing stored locally. */
const newDevice = () => resetAccountKeysForTests(memoryStore())

async function signInWith(user: User, password: string) {
  const { vaultKey } = await passwordKeys(password, user.key_salt!)
  await afterPasswordSignIn(user, vaultKey, user.key_salt!)
}

const passwordUser = async (): Promise<User> => ({
  id: 'u1',
  email: 'a@example.com',
  display_name: 'A',
  key_salt: await newSalt(),
})

beforeEach(() => {
  server = null
  newDevice()
})

describe('the login key', () => {
  it('is the same Argon2id as Node computes (the test tools sign in with it)', () => {
    const salt = new Uint8Array(16).fill(3)
    const wasm = derivePasswordKeys('correct horse battery', salt)
    const node = argon2Sync('argon2id', {
      message: 'correct horse battery',
      nonce: salt,
      parallelism: 1,
      tagLength: 64,
      memory: 64 * 1024,
      passes: 3,
    })
    expect(Buffer.from(wasm).equals(node)).toBe(true)
  })
})

describe('account keys (ADR 0029)', () => {
  it('a password account makes its keys at the first sign-in; another device opens them', async () => {
    const user = await passwordUser()
    await signInWith(user, 'correct horse battery')
    const first = accountKeys()
    expect(first?.secret).toHaveLength(64)
    expect(server?.vault_secret).toBe('password')

    newDevice()
    await signInWith(user, 'correct horse battery')
    expect(accountKeys()?.secret).toEqual(first?.secret)
    expect(accountKeys()?.publicKey).toEqual(first?.publicKey)
  })

  it('a Google account sets a message password, which opens its keys elsewhere', async () => {
    const user = { id: 'g1', email: 'g@example.com', display_name: 'G', key_salt: null }
    await checkKeys(user)
    expect(accountKeys()).toBeUndefined()
    await createWithMessagePassword(user, 'my message password')
    const first = accountKeys()

    newDevice()
    await checkKeys(user)
    expect(accountKeys()).toBeUndefined()
    await expect(unlock(user, 'wrong message password')).rejects.toBeInstanceOf(WrongSecret)
    await unlock(user, 'my message password')
    expect(accountKeys()?.secret).toEqual(first?.secret)
  })

  it('after a password reset the previous password still opens them, or the user starts over', async () => {
    const user = await passwordUser()
    await signInWith(user, 'the old password')
    const old = accountKeys()

    // Reset: a new salt and password; the vault is still sealed with the old one.
    newDevice()
    const reset = { ...user, key_salt: await newSalt() }
    await signInWith(reset, 'the new password')
    expect(accountKeys()).toBeUndefined()
    await unlock(reset, 'the old password')
    expect(accountKeys()?.secret).toEqual(old?.secret)
    // Now sealed with the new password: another device opens them at sign-in.
    newDevice()
    await signInWith(reset, 'the new password')
    expect(accountKeys()?.secret).toEqual(old?.secret)

    // Or new keys, sealed with the password just used to sign in.
    newDevice()
    await signInWith(reset, 'the new password')
    await startOver(reset)
    expect(accountKeys()?.publicKey).not.toEqual(old?.publicKey)
    const fresh = accountKeys()
    newDevice()
    await signInWith(reset, 'the new password')
    expect(accountKeys()?.publicKey).toEqual(fresh?.publicKey)
  })

  it('signing out forgets them on this device', async () => {
    const user = await passwordUser()
    const store = memoryStore()
    resetAccountKeysForTests(store)
    await signInWith(user, 'correct horse battery')
    expect(await store.get('u1')).toBeDefined()
    await forgetKeys('u1')
    expect(accountKeys()).toBeUndefined()
    expect(await store.get('u1')).toBeUndefined()
  })
})
