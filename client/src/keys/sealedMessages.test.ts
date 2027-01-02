// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Envelope, KeyState, Place } from '../api/groupKeys'
import { ApiError } from '../api/http'
import {
  accountPublic,
  initSync,
  newAccountSecret,
  openSealed,
  sealTo,
  sign,
} from '../e2ee/mls-pkg/nosilence_mls.js'
import { checkKeys, resetAccountKeysForTests } from './accountKeys'
import { fromBase64, toBase64 } from './base64'
import { openMessage, openNoticeText, openText, sealMessage, searchTokens } from './sealedMessages'
import { forgetKeyrings, keyring, onKeysCame, refreshKeyring } from './groupKeys'
import { memoryStore, type KeyStore } from './keyStore'

/**
 * The server's side of ADR 0030 and 0032, in memory: it keeps sealed
 * envelopes, checks versions, and gives members the versions they lack from
 * its escrow (a real key pair here).
 */
const server = {
  version: null as number | null,
  rotation: false,
  /** Set: asking for keys fails with this. */
  down: undefined as ApiError | undefined,
  members: {} as Record<string, string>,
  envelopes: new Map<string, Envelope & { user_id: string }>(),
  escrows: new Map<number, string>(),
  me: '',
}
let escrowSecret: Uint8Array
const te = new TextEncoder()

vi.mock('../api/keys', () => ({
  escrowKey: () => Promise.resolve(toBase64(accountPublic(escrowSecret))),
}))

/** What the server does when a member's app asks: seal from the escrow what they lack. */
function grant(place: Place) {
  const pub = server.members[server.me]
  for (const [version, escrow] of server.escrows) {
    if (!pub || stored(version, server.me)) continue
    const raw = openSealed(
      escrowSecret,
      fromBase64(escrow),
      te.encode(`nosilence ${place.kind} key escrow v1|${place.id}|${version}`),
    )
    const context = te.encode(`nosilence ${place.kind} key v1|${place.id}|${version}|${server.me}`)
    const sealed = sealTo(fromBase64(pub), raw, context)
    const both = new Uint8Array(context.length + sealed.length)
    both.set(context)
    both.set(sealed, context.length)
    server.envelopes.set(`${version}|${server.me}`, {
      version,
      user_id: server.me,
      sealed: toBase64(sealed),
      signature: toBase64(sign(escrowSecret, both)),
      sealed_by: null,
      sealer_public_key: null,
    })
  }
}
const stored = (version: number, userId: string) => server.envelopes.get(`${version}|${userId}`)

vi.mock('../api/groupKeys', () => ({
  keyState: async (place: Place): Promise<KeyState> => {
    if (server.down) throw server.down
    grant(place)
    const mine = [...server.envelopes.values()].filter((e) => e.user_id === server.me)
    const have = mine.map((e) => e.version)
    return {
      version: server.version,
      rotation_needed: server.rotation,
      envelopes: mine.map((e) => ({
        ...e,
        sealer_public_key: e.sealed_by
          ? server.members[e.sealed_by]
          : toBase64(accountPublic(escrowSecret)),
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
  createKey: async (_p: unknown, version: number, escrow: string) => {
    if (version !== (server.version ?? 0) + 1)
      throw new ApiError("the community's key has changed", 409)
    server.escrows.set(version, escrow)
    server.version = version
    server.rotation = false
  },
  setEscrow: async () => undefined,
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
  escrowSecret = newAccountSecret()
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
  server.escrows.clear()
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

  it('a message is shown only as the words of who sealed it (ADR 0202)', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const other = { id: '22222222-2222-4222-8222-222222222222', display_name: 'Cem' }
    await person(id)
    await as(id)
    const sealed = await sealMessage(C, CH, 'benim sözüm')
    const by = (author: { id: string; display_name: string } | null) =>
      ({ ...wire('m1', sealed), author }) as never
    const me = { id, display_name: 'Ayşe' }

    expect(await openMessage(C, by(me))).toMatchObject({ text: 'benim sözüm' })
    // The account is gone: "Deleted user" said it.
    expect(await openMessage(C, by(null))).toMatchObject({ text: 'benim sözüm' })
    const forged = await openMessage(C, by(other))
    expect(forged).toMatchObject({ text: '', forged: true, attachments: [] })
    expect(forged.locked).toBeUndefined()
    expect(await openNoticeText(C, CH, sealed, me)).toBe('benim sözüm')
    expect(await openNoticeText(C, CH, sealed, other)).toBeNull()

    // An answer that quotes it under another name quotes nothing.
    const quote = {
      ...(by(me) as object),
      reply_to: { id: 'm1', author: other, ...sealed },
    } as never
    expect((await openMessage(C, quote)).reply_to?.text).toBe('')

    // Never sealed: only a webhook's post, and a call's line, come like that.
    const bare = { id: 'm2', seq: 2, channel_id: CH, text: 'hi', inserted_at: '2026-12-01' }
    expect(await openMessage(C, { ...bare, author: other } as never)).toMatchObject({
      text: '',
      forged: true,
    })
    expect(await openNoticeText(C, CH, bare, other)).toBeNull()
    const hook = { ...bare, author: null, webhook: { id: null, name: 'CI', avatar: null } }
    expect(await openMessage(C, hook as never)).toMatchObject({ text: 'hi' })
  })

  it('a link card travels sealed, its picture as one of the files (ADR 0041)', async () => {
    await as('ayse')
    const picture = {
      id: 'f1',
      name: 'preview.webp',
      type: 'image/webp',
      size: 9,
      key: 'k',
      iv: 'i',
    }
    const link = {
      url: 'https://example.org/catan',
      title: 'Catan rules',
      description: 'Ten minutes',
      site: 'example.org',
      image: { ...picture, url: 'https://store/old' },
    }
    const sealed = await sealMessage(C, CH, 'look https://example.org/catan', [], undefined, link)
    expect(sealed.ciphertext).not.toContain('Catan')

    await as('burak')
    const opened = await openMessage(C, wire('m1', sealed))
    expect(opened.link).toEqual({ ...link, image: { ...picture, url: 'https://store/f1' } })
    // The picture is the card's, not one of the message's files.
    expect(opened.attachments).toEqual([])
  })

  it('a forwarded copy says where it came from, sealed; only app pages are links (ADR 0043)', async () => {
    await as('ayse')
    const href = `/c/${'1'.repeat(8)}-1111-1111-1111-${'1'.repeat(12)}/${'2'.repeat(8)}-2222-2222-2222-${'2'.repeat(12)}?m=${'3'.repeat(8)}-3333-3333-3333-${'3'.repeat(12)}`
    const forwarded = {
      from: '#plans · Board Games',
      at: '2026-12-01T10:00:00Z',
      href,
      community: 'c1',
    }
    const sealed = await sealMessage(C, CH, 'Saturday', [], undefined, undefined, forwarded)
    expect(sealed.ciphertext).not.toContain('plans')
    await as('burak')
    expect((await openMessage(C, wire('m1', sealed))).forwarded).toEqual(forwarded)

    await as('ayse')
    const outside = await sealMessage(C, CH, 'x', [], undefined, undefined, {
      ...forwarded,
      href: 'https://evil.example/?m=1',
    })
    await as('burak')
    expect((await openMessage(C, wire('m2', outside))).forwarded).toEqual({
      from: '#plans · Board Games',
      at: '2026-12-01T10:00:00Z',
    })
  })

  it('a sticker message carries only its id, sealed (ADR 0065)', async () => {
    await as('ayse')
    const id = '0b6f6c3e-1d2a-4f5b-9c8d-7e6f5a4b3c2d'
    const sealed = await sealMessage(C, CH, '', [], undefined, undefined, undefined, id)
    expect(sealed.ciphertext).not.toContain(id)
    await as('burak')
    expect((await openMessage(C, wire('m1', sealed))).sticker).toBe(id)
    expect(await openNoticeText(C, CH, sealed)).toBe('Sent a sticker')
    // Anything but an id is not taken for one.
    await as('ayse')
    const odd = await sealMessage(C, CH, 'x', [], undefined, undefined, undefined, '../x')
    await as('burak')
    expect((await openMessage(C, wire('m2', odd))).sticker).toBeUndefined()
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

  it('a new member reads the history at once, from the escrow: no member has to be online', async () => {
    await as('ayse')
    const before = await sealMessage(C, CH, 'eski mesaj')
    expect(server.escrows.has(1)).toBe(true)

    await person('deniz')
    await as('deniz')
    expect(await openText(C, CH, before)).toBe('eski mesaj')
    expect(stored(1, 'deniz')?.sealed_by).toBeNull()
  })
})

describe('a key nobody can give (made before the escrow)', () => {
  it('the member who cannot open the current version makes the next one and sends', async () => {
    await as('ayse')
    await sealMessage(C, CH, 'eski')
    // As if made before the escrow, and Burak's envelope sealed to keys he lost.
    server.escrows.clear()
    server.envelopes.delete('1|burak')

    await as('burak')
    const sealed = await sealMessage(C, CH, 'yeniden başlıyoruz')
    expect(sealed.key_version).toBe(2)
    await as('ayse')
    expect(await openText(C, CH, sealed)).toBe('yeniden başlıyoruz')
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

describe('keys that could not be had (ADR 0216)', () => {
  const place = { kind: 'community' as const, id: 'late' }
  afterEach(() => {
    vi.useRealTimers()
    server.down = undefined
    forgetKeyrings()
  })

  it('are asked for again until they are here, and then it is told', async () => {
    await person('ada')
    await as('ada')
    const came = vi.fn()
    const stop = onKeysCame(came)
    vi.useFakeTimers()
    server.down = new ApiError('no connection', 0)
    await expect(keyring(place)).rejects.toThrow('no connection')
    await vi.advanceTimersByTimeAsync(4_000)
    expect(came).not.toHaveBeenCalled()
    server.down = undefined
    await vi.advanceTimersByTimeAsync(10_000)
    expect(came).toHaveBeenCalledExactlyOnceWith(place)
    // Here now: nothing is asked any more, nor told.
    await vi.advanceTimersByTimeAsync(60_000)
    await refreshKeyring(place)
    expect(came).toHaveBeenCalledTimes(1)
    stop()
  })

  it('are not asked for again where they are refused, nor after signing out', async () => {
    await person('ada')
    await as('ada')
    const came = vi.fn()
    const stop = onKeysCame(came)
    vi.useFakeTimers()
    for (const [status, leave] of [
      [403, false],
      [0, true],
    ] as const) {
      server.down = new ApiError('no', status)
      await expect(keyring(place)).rejects.toThrow('no')
      if (leave) forgetKeyrings()
      server.down = undefined
      await vi.advanceTimersByTimeAsync(60_000)
      expect(came).not.toHaveBeenCalled()
      forgetKeyrings()
    }
    stop()
  })
})
