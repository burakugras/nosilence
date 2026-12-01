// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Envelope, KeyState } from '../api/groupKeys'
import { ApiError } from '../api/http'
import { accountPublic, initSync, newAccountSecret } from '../e2ee/mls-pkg/nosilence_mls.js'
import { checkKeys, resetAccountKeysForTests } from './accountKeys'
import { toBase64 } from './base64'
import { openMessage, openText, sealMessage, searchTokens } from './sealedMessages'
import { forgetKeyrings, keyring, refreshKeyring } from './groupKeys'
import { memoryStore, type KeyStore } from './keyStore'

/**
 * The server's side of ADR 0030, in memory: it keeps sealed envelopes and
 * checks versions, but never sees a key.
 */
const server = {
  version: null as number | null,
  rotation: false,
  members: {} as Record<string, string>,
  envelopes: new Map<string, Envelope & { user_id: string }>(),
  me: '',
}
const stored = (version: number, userId: string) => server.envelopes.get(`${version}|${userId}`)

vi.mock('../api/groupKeys', () => ({
  keyState: async (): Promise<KeyState> => {
    const mine = [...server.envelopes.values()].filter((e) => e.user_id === server.me)
    const have = mine.map((e) => e.version)
    return {
      version: server.version,
      rotation_needed: server.rotation,
      envelopes: mine.map((e) => ({
        ...e,
        sealer_public_key: e.sealed_by ? server.members[e.sealed_by] : null,
      })),
      members: server.members,
      pending: Object.entries(server.members)
        .map(([user_id, public_key]) => ({
          user_id,
          public_key,
          versions: have.filter((v) => !stored(v, user_id)),
        }))
        .filter((p) => have.length > 0 && p.versions.length > 0),
    }
  },
  createKey: async (
    _p: unknown,
    version: number,
    envelopes: Record<string, { sealed: string; signature: string }>,
  ) => {
    const same = Object.keys(envelopes).sort().join() === Object.keys(server.members).sort().join()
    if (version !== (server.version ?? 0) + 1 || !same)
      throw new ApiError("the community's key has changed", 409)
    for (const [user_id, e] of Object.entries(envelopes))
      server.envelopes.set(`${version}|${user_id}`, {
        ...e,
        user_id,
        version,
        sealed_by: server.me,
        sealer_public_key: null,
      })
    server.version = version
    server.rotation = false
  },
  shareKeys: async (
    _p: unknown,
    envelopes: { user_id: string; version: number; sealed: string; signature: string }[],
  ) => {
    for (const e of envelopes)
      server.envelopes.set(`${e.version}|${e.user_id}`, {
        ...e,
        sealed_by: server.me,
        sealer_public_key: null,
      })
  },
}))

beforeAll(() => {
  initSync({
    module: readFileSync(new URL('../e2ee/mls-pkg/nosilence_mls_bg.wasm', import.meta.url)),
  })
})

type Person = { id: string; store: KeyStore }
const people = new Map<string, Person>()

/** A member with account keys (ADR 0029), known to the server. */
async function person(id: string) {
  const secret = newAccountSecret()
  const publicKey = accountPublic(secret)
  const store = memoryStore()
  await store.put(id, { secret, publicKey })
  server.members[id] = toBase64(publicKey)
  people.set(id, { id, store })
}

/** This device is now signed in as `id`. */
async function as(id: string) {
  server.me = id
  forgetKeyrings()
  resetAccountKeysForTests(people.get(id)!.store)
  await checkKeys({ id, email: `${id}@example.com`, display_name: id })
}

const C = { kind: 'community' as const, id: 'community-1' }
const CH = 'channel-1'

/** What the server stores and sends back for a sealed message. */
const wire = (id: string, sealed: Awaited<ReturnType<typeof sealMessage>>) => ({
  id,
  seq: 1,
  channel_id: CH,
  author: null,
  inserted_at: '2026-12-01T10:00:00Z',
  ciphertext: sealed.ciphertext,
  key_version: sealed.key_version,
  attachments: [{ id: 'f1', url: 'https://store/f1' }] as never,
})

beforeEach(async () => {
  Object.assign(server, { version: null, rotation: false, members: {}, me: '' })
  server.envelopes.clear()
  people.clear()
  await person('ayse')
  await person('burak')
})

describe('channel messages (ADR 0030)', () => {
  it('the first sender makes the key; every member opens the message, files included', async () => {
    await as('ayse')
    const file = {
      id: 'f1',
      name: 'plan.pdf',
      type: 'application/pdf',
      size: 10,
      key: 'k',
      iv: 'i',
    }
    const sealed = await sealMessage(C, CH, 'Akşam toplantısı 8’de', [file])
    expect(server.version).toBe(1)
    expect(sealed.ciphertext).not.toContain('toplant')

    await as('burak')
    const opened = await openMessage(C, wire('m1', sealed))
    expect(opened.text).toBe('Akşam toplantısı 8’de')
    expect(opened.attachments).toEqual([{ ...file, url: 'https://store/f1' }])
    expect(opened.locked).toBeUndefined()

    // Bound to its channel: moved to another, it does not open.
    expect(await openText(C, 'channel-2', sealed)).toBeNull()
  })

  it('an envelope the server made up (not signed by a member) is not used', async () => {
    await as('ayse')
    const sealed = await sealMessage(C, CH, 'gizli')
    const envelope = stored(1, 'burak')!
    server.envelopes.set('1|burak', { ...envelope, signature: toBase64(new Uint8Array(64)) })

    await as('burak')
    const opened = await openMessage(C, wire('m1', sealed))
    expect(opened.locked).toBe(true)
    expect(opened.text).toBe('')
  })

  it('the blind index: a searched word start matches; letters are folded', async () => {
    await as('ayse')
    const sealed = await sealMessage(C, CH, 'Yarın İstanbul’da TOPLANTI')
    const tokens = await searchTokens(C, ['toplan', 'istanbul', 'yok'])
    expect(sealed.search_tokens).toContain(tokens[1][0])
    expect(sealed.search_tokens).toContain(tokens[1][1])
    expect(sealed.search_tokens).not.toContain(tokens[1][2])
    expect(new Set(sealed.search_tokens).size).toBe(sealed.search_tokens.length)
    for (const t of sealed.search_tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{11}$/)
  })

  it('after someone leaves, the next message has a new key they never get', async () => {
    await person('cem')
    await as('ayse')
    await sealMessage(C, CH, 'herkese')

    // Cem leaves: the server marks a new key as due.
    delete server.members.cem
    server.rotation = true
    await refreshKeyring(C)
    const after = await sealMessage(C, CH, 'cem gittikten sonra')
    expect(after.key_version).toBe(2)
    expect(stored(2, 'cem')).toBeUndefined()

    await as('burak')
    expect(await openText(C, CH, after)).toBe('cem gittikten sonra')
  })

  it('a new member gets the earlier keys from a member’s app and reads the history', async () => {
    await as('ayse')
    const before = await sealMessage(C, CH, 'eski mesaj')

    await person('deniz')
    await as('deniz')
    expect((await openMessage(C, wire('m1', before))).locked).toBe(true)

    // Ayşe's app loads the keys (on a join event), seals them to Deniz.
    await as('ayse')
    await keyring(C)
    await vi.waitFor(() => expect(stored(1, 'deniz')).toBeDefined())

    await as('deniz')
    expect(await openText(C, CH, before)).toBe('eski mesaj')
  })
})

describe('conversation messages (ADR 0031)', () => {
  const D = { kind: 'conversation' as const, id: 'conversation-1' }

  it('work the same way, and their keys are bound to the conversation', async () => {
    await as('ayse')
    const sealed = await sealMessage(D, D.id, 'Yarın görüşelim')

    await as('burak')
    expect(await openText(D, D.id, sealed)).toBe('Yarın görüşelim')
    // Not in another conversation…
    expect(await openText(D, 'conversation-2', sealed)).toBeNull()
    // …and the envelopes made for it open nothing in a community of the same id.
    expect(await openText({ kind: 'community', id: D.id }, D.id, sealed)).toBeNull()
  })
})
