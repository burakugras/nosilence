// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { argon2Sync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../api/accounts'
import type { KeysUpload, StoredKeys } from '../api/keys'
import {
  accountPublic,
  derivePasswordKeys,
  initSync,
  newAccountSecret,
  openSealed,
} from '../e2ee/mls-pkg/nosilence_mls.js'
import {
  accountKeys,
  afterPasswordSignIn,
  checkKeys,
  forgetKeys,
  keysState,
  resetAccountKeysForTests,
} from './accountKeys'
import { fromBase64, toBase64 } from './base64'
import { identitySecret, identityState, resetIdentity } from './identity'
import { memoryStore, type SavedKeys } from './keyStore'
import { newSalt, passwordKeys } from './passwordKeys'

// The server's side (ADR 0029, 0032), in memory, with a real escrow key pair.
let escrowSecret: Uint8Array
let server: (KeysUpload & { user_id: string }) | null = null
let saves = 0
vi.mock('../api/keys', () => ({
  escrowKey: () => Promise.resolve(toBase64(accountPublic(escrowSecret))),
  myKeys: (): Promise<StoredKeys | null> =>
    Promise.resolve(
      server && {
        public_key: server.public_key,
        has_escrow: !!server.escrow,
        vault: server.vault ?? null,
        vault_salt: server.vault_salt ?? null,
        vault_secret: server.vault_secret ?? null,
      },
    ),
  saveMyKeys: (keys: KeysUpload, replace: boolean) => {
    if (server && !replace) return Promise.reject(new Error('conflict'))
    saves++
    server = { ...keys, user_id: 'u1' }
    return Promise.resolve(keys)
  },
  recoverKeys: () => {
    if (!server?.escrow) return Promise.resolve(null)
    const context = new TextEncoder().encode(`nosilence account escrow v1|${server.user_id}`)
    return Promise.resolve(toBase64(openSealed(escrowSecret, fromBase64(server.escrow), context)))
  },
}))

// The call identity on the server (ADR 0050): only its public key.
let identityOnServer: string | null = null
vi.mock('../api/identity', async () => {
  const { ApiError } = await import('../api/http')
  const { applyIdentityEvent } = await import('../keys/identity')
  return {
    myIdentity: () => Promise.resolve(identityOnServer),
    saveIdentity: async (key: string, replace = false) => {
      if (identityOnServer && !replace) throw new ApiError('exists', 409)
      identityOnServer = key
      // The gateway may tell this device before the request answers.
      if (replace) void applyIdentityEvent('identity_changed', { identity_key: key })
    },
  }
})

// Real Argon2id, AES-GCM and sealed boxes (the WebAssembly module built from client/mls).
beforeAll(() => {
  initSync({
    module: readFileSync(new URL('../e2ee/mls-pkg/nosilence_mls_bg.wasm', import.meta.url)),
  })
  escrowSecret = newAccountSecret()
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
  identityOnServer = null
  saves = 0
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

describe('account keys (ADR 0029, 0032)', () => {
  it('made at the first sign-in, sealed to the escrow and in the vault; another device opens the vault', async () => {
    const user = await passwordUser()
    await signInWith(user, 'correct horse battery')
    const first = accountKeys()
    expect(first?.secret).toHaveLength(64)
    expect(server?.escrow && server.vault_secret).toBe('password')

    newDevice()
    saves = 0
    await signInWith(user, 'correct horse battery')
    expect(accountKeys()?.secret).toEqual(first?.secret)
    expect(saves).toBe(0)
  })

  it('a forgotten password loses nothing: the escrow gives the same keys, and the vault is resealed', async () => {
    const user = await passwordUser()
    await signInWith(user, 'the old password')
    const old = accountKeys()

    // Reset: a new salt and password, and a new device.
    newDevice()
    const reset = { ...user, key_salt: await newSalt() }
    await signInWith(reset, 'the new password')
    expect(accountKeys()?.secret).toEqual(old?.secret)
    expect(server?.vault_salt).toBe(reset.key_salt)

    // The vault now opens with the new password on its own.
    newDevice()
    await signInWith(reset, 'the new password')
    expect(accountKeys()?.secret).toEqual(old?.secret)
  })

  it('an account without a password (Google) gets its keys with no step, on any device', async () => {
    const user = { id: 'u1', email: 'g@example.com', display_name: 'G', key_salt: null }
    await checkKeys(user)
    const first = accountKeys()
    expect(first).toBeDefined()
    expect(server?.vault).toBeUndefined()

    newDevice()
    await checkKeys(user)
    expect(accountKeys()?.secret).toEqual(first?.secret)
  })

  it('a slower earlier check (another account) does not change what the screens show', async () => {
    let fail!: () => void
    const slow = new Promise<never>((_, reject) => (fail = () => reject(new Error('offline'))))
    const store = memoryStore()
    const secret = newAccountSecret()
    await store.put('u2', { secret, publicKey: accountPublic(secret) })
    const get = store.get
    store.get = (id) => (id === 'u1' ? slow : get(id))
    resetAccountKeysForTests(store)

    const first = checkKeys({ id: 'u1', email: 'a@example.com', display_name: 'A' })
    await checkKeys({ id: 'u2', email: 'b@example.com', display_name: 'B' })
    fail()
    await first
    expect(keysState().status).toBe('ready')
    expect(accountKeys()?.userId).toBe('u2')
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

describe('keys on this device that are broken (ADR 0201)', () => {
  it.each([
    ['of another shape', { hello: 1 }],
    ['too short', { secret: new Uint8Array(3), publicKey: new Uint8Array(3) }],
    ['not a pair', { secret: new Uint8Array(64).fill(7), publicKey: new Uint8Array(64) }],
  ])('%s: the good ones come from the server, and the identity stays', async (_, broken) => {
    const user = { id: 'u1', email: 'g@example.com', display_name: 'G', key_salt: null }
    const store = memoryStore()
    resetAccountKeysForTests(store)
    await checkKeys(user)
    const good = (await store.get('u1'))!
    expect(good.identity).toHaveLength(32)

    await store.put('u1', { ...broken, identity: good.identity } as unknown as SavedKeys)
    resetAccountKeysForTests(store)
    await checkKeys(user)
    expect(keysState().status).toBe('ready')
    expect(accountKeys()?.secret).toEqual(good.secret)
    expect(await store.get('u1')).toEqual(good)
    expect(identityState()).toBe('confirmed')
  })
})

describe('the call identity (ADR 0050)', () => {
  it('made once, carried by the password vault to other devices, never by the escrow', async () => {
    const user = await passwordUser()
    await signInWith(user, 'correct horse battery')
    expect(identityState()).toBe('confirmed')
    const identity = identitySecret()
    expect(identity).toHaveLength(32)
    expect(identityOnServer).toBeTruthy()

    // The escrow holds only the account secret.
    const context = new TextEncoder().encode('nosilence account escrow v1|u1')
    const escrowed = openSealed(escrowSecret, fromBase64(server!.escrow), context)
    expect(escrowed).toHaveLength(64)

    newDevice()
    await signInWith(user, 'correct horse battery')
    expect(identityState()).toBe('confirmed')
    expect(identitySecret()).toEqual(identity)
  })

  it('a device that cannot open the vault is unconfirmed, until it starts over', async () => {
    const user = await passwordUser()
    await signInWith(user, 'correct horse battery')
    const identity = identitySecret()

    // A reset password: the escrow gives the account keys, not the identity.
    newDevice()
    const reset = { ...user, key_salt: await newSalt() }
    await signInWith(reset, 'the new password')
    expect(accountKeys()?.secret).toHaveLength(64)
    expect(identityState()).toBe('unconfirmed')
    expect(identitySecret()).toBeUndefined()

    // Starting over: a new key on the server, and in the new vault.
    await resetIdentity()
    expect(identityState()).toBe('confirmed')
    expect(identitySecret()).not.toEqual(identity)
    newDevice()
    await signInWith(reset, 'the new password')
    expect(identityState()).toBe('confirmed')
  })

  it('a confirmed device that starts over keeps its new key', async () => {
    const user = await passwordUser()
    await signInWith(user, 'correct horse battery')
    const old = identitySecret()

    // The gateway's news of the new key arrives before the request answers.
    await resetIdentity()
    expect(identityState()).toBe('confirmed')
    expect(identitySecret()).toBeDefined()
    expect(identitySecret()).not.toEqual(old)
  })

  it('a key this device kept but the account replaced is let go', async () => {
    const user = await passwordUser()
    const store = memoryStore()
    resetAccountKeysForTests(store)
    await signInWith(user, 'correct horse battery')
    expect((await store.get('u1'))?.identity).toHaveLength(32)

    identityOnServer = toBase64(new Uint8Array(32).fill(9))
    resetAccountKeysForTests(store)
    await checkKeys(user)
    expect(identityState()).toBe('unconfirmed')
    expect((await store.get('u1'))?.identity).toBeUndefined()
  })
})
