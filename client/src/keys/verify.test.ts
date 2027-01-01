// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VerificationRecord, VerifyMessage } from '../api/identity'
import {
  Pairing,
  identityPublic,
  identitySign,
  initSync,
  newIdentitySecret,
} from '../e2ee/mls-pkg/nosilence_mls.js'
import { fromBase64, toBase64 } from './base64'
import { verdicts } from './callIdentity'
import { settleIdentity } from './identity'
import { loadVerified, setVerifiedApiForTests, verifiedNow } from './verified'
import {
  answerVerify,
  applyVerifyEvent,
  confirmVerify,
  rejectVerify,
  resetVerifyForTests,
  setVerifyApiForTests,
  startVerify,
  useVerify,
} from './verify'

let myKey = ''
vi.mock('../api/identity', () => ({
  myIdentity: () => Promise.resolve(myKey),
  saveIdentity: () => Promise.resolve(),
  myVerifications: () => Promise.resolve([]),
  saveVerification: () => Promise.resolve(),
  removeVerification: () => Promise.resolve(),
  identityKeysOf: () => Promise.resolve({}),
  sendVerify: () => Promise.resolve(),
}))
let view: ReturnType<typeof useVerify> = null
vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useSyncExternalStore: (subscribe: (l: () => void) => () => void, get: () => unknown) => {
    subscribe(() => (view = get() as typeof view))
    return get()
  },
}))

const port = { userId: 'me', persist: async () => {}, reseal: async () => {} }
const sent: VerifyMessage[] = []
const last = (step: VerifyMessage['step']) => sent.filter((m) => m.step === step).at(-1)!
let saved: VerificationRecord[] = []
let mySecret: Uint8Array
let peerSecret: Uint8Array
/** The key the server gives for the peer (it may lie). */
let peerKeyOnServer = ''

beforeAll(() => {
  initSync({
    module: readFileSync(new URL('../e2ee/mls-pkg/nosilence_mls_bg.wasm', import.meta.url)),
  })
  useVerify()
})

beforeEach(async () => {
  sent.length = 0
  saved = []
  resetVerifyForTests()
  mySecret = newIdentitySecret()
  peerSecret = newIdentitySecret()
  myKey = toBase64(identityPublic(mySecret))
  peerKeyOnServer = toBase64(identityPublic(peerSecret))
  setVerifyApiForTests({
    identityKeysOf: async () => ({ peer: peerKeyOnServer }),
    sendVerify: async (_to, m) => void sent.push(m),
  })
  setVerifiedApiForTests({
    myVerifications: async () => saved,
    saveVerification: async (r) => void saved.push(r),
    removeVerification: async () => {},
  })
  await settleIdentity(port, mySecret)
})

const peer = { id: 'peer', name: 'Ayşe' }
const event = (step: VerifyMessage['step'], verification: string, data?: Uint8Array) =>
  applyVerifyEvent({
    from: 'peer',
    from_name: 'Ayşe',
    verification,
    step,
    data: data && toBase64(data),
  })
const keys = (asker: string, answerer: string) =>
  Uint8Array.of(...fromBase64(asker), ...fromBase64(answerer))

describe('verifying a person (ADR 0050)', () => {
  it('both see the same emoji; saying they match records the key, signed', async () => {
    await startVerify(peer)
    const request = last('request')
    expect(view).toMatchObject({ phase: 'waiting', role: 'asker' })

    // Ayşe's side, by hand.
    const theirs = new Pairing(false)
    await event('answer', request.verification, theirs.public)
    const reveal = fromBase64(last('reveal').data!)
    theirs.setOther(reveal.slice(0, 32), fromBase64(request.data!))
    const expected = Array.from(theirs.emojiWith(keys(myKey, peerKeyOnServer)))
    expect(view).toMatchObject({ phase: 'compare', emoji: expected })

    await confirmVerify()
    expect(view).toMatchObject({ phase: 'verified' })
    expect(last('done').verification).toBe(request.verification)
    expect(saved).toHaveLength(1)
    await loadVerified()
    expect(verifiedNow().get('peer')).toBe(peerKeyOnServer)

    await event('done', request.verification)
    expect(view).toMatchObject({ theyConfirmed: true })
  })

  it('a false key from the server gives other emoji', async () => {
    // The server tells us a key of its own for Ayşe.
    const real = peerKeyOnServer
    peerKeyOnServer = toBase64(identityPublic(newIdentitySecret()))
    await startVerify(peer)
    const request = last('request')
    const theirs = new Pairing(false)
    await event('answer', request.verification, theirs.public)
    theirs.setOther(fromBase64(last('reveal').data!).slice(0, 32), fromBase64(request.data!))
    // Ayşe binds her real key.
    expect(view?.emoji).not.toEqual(Array.from(theirs.emojiWith(keys(myKey, real))))
    await rejectVerify()
    expect(view).toMatchObject({ phase: 'mismatch' })
    expect(saved).toHaveLength(0)
  })

  it('answering: asked first, emoji only after the reveal', async () => {
    const asker = new Pairing(true)
    await event('request', 'v-1', asker.commitment)
    expect(view).toMatchObject({ phase: 'asked', role: 'answerer', peer })
    await answerVerify()
    const mine = fromBase64(last('answer').data!)
    asker.setOther(mine, undefined)
    await event('reveal', 'v-1', Uint8Array.of(...asker.public, ...mine))
    expect(view).toMatchObject({
      phase: 'compare',
      emoji: Array.from(asker.emojiWith(keys(peerKeyOnServer, myKey))),
    })
  })

  it('records signed by someone else are not trusted', async () => {
    const forger = newIdentitySecret()
    const message = new TextEncoder().encode('nosilence verified v1|me|peer|')
    saved = [
      {
        user_id: 'peer',
        identity_key: peerKeyOnServer,
        signature: toBase64(
          identitySign(forger, Uint8Array.of(...message, ...fromBase64(peerKeyOnServer))),
        ),
      },
    ]
    await loadVerified()
    expect(verifiedNow().size).toBe(0)
  })
})

describe('in a call', () => {
  const key = toBase64(new Uint8Array(32).fill(1))
  const hex = '01'.repeat(32)
  const records = new Map([
    ['a', key],
    ['b', key],
    ['c', key],
  ])

  it('a shield only when every device of theirs proved the verified key', () => {
    const v = verdicts(
      [`a:${hex}`, `a:${hex}`, `b:${'02'.repeat(32)}`, `c:`, `d:${hex}`, `me:`],
      records,
    )
    expect(Object.fromEntries(v)).toEqual({ a: 'verified', b: 'changed', c: 'unproven' })
    expect(verdicts([`a:${hex}`, 'a:!'], records).get('a')).toBe('unproven')
  })
})

describe('verifying takes one answer, and one request at a time (ADR 0208)', () => {
  it('a second answer, while the first is being told, changes nothing', async () => {
    await settleIdentity(port, mySecret)
    let letGo = () => {}
    setVerifyApiForTests({
      sendVerify: (_to, m) => {
        sent.push(m)
        return m.step === 'reveal' ? new Promise<void>((r) => (letGo = r)) : Promise.resolve()
      },
    })
    await startVerify({ id: 'peer', name: 'Peer' })
    const request = last('request')
    const first = new Pairing(false)
    const answer = (p: Pairing) =>
      applyVerifyEvent({
        from: 'peer',
        from_name: 'Peer',
        verification: request.verification,
        step: 'answer',
        data: toBase64(p.public),
      })
    const going = answer(first)
    await vi.waitFor(() => expect(last('reveal')).toBeDefined())
    void answer(new Pairing(false))
    letGo()
    await going
    first.setOther(fromBase64(last('reveal').data!).slice(0, 32), fromBase64(request.data!))
    const keys = Uint8Array.of(...fromBase64(myKey), ...fromBase64(peerKeyOnServer))
    expect(view).toMatchObject({ phase: 'compare', emoji: Array.from(first.emojiWith(keys)) })
    expect(sent.filter((m) => m.step === 'reveal')).toHaveLength(1)
  })

  it('buttons pressed twice ask and answer once', async () => {
    await settleIdentity(port, mySecret)
    await Promise.all([
      startVerify({ id: 'peer', name: 'Peer' }),
      startVerify({ id: 'peer', name: 'Peer' }),
    ])
    expect(sent.filter((m) => m.step === 'request')).toHaveLength(1)
    resetVerifyForTests()
    await applyVerifyEvent({
      from: 'peer',
      from_name: 'Peer',
      verification: 'verify-twice',
      step: 'request',
      data: toBase64(new Pairing(true).commitment),
    })
    await Promise.all([answerVerify(), answerVerify()])
    expect(sent.filter((m) => m.step === 'answer')).toHaveLength(1)
  })

  it('someone whose app was reloaded can ask again', async () => {
    await settleIdentity(port, mySecret)
    const ask = (from: string, verification: string) =>
      applyVerifyEvent({
        from,
        from_name: from,
        verification,
        step: 'request',
        data: toBase64(new Pairing(true).commitment),
      })
    await ask('peer', 'verify-before')
    await ask('peer', 'verify-after')
    // Another person does not push the first aside.
    await ask('other', 'verify-other')
    await answerVerify()
    expect(last('answer').verification).toBe('verify-after')
  })
})
