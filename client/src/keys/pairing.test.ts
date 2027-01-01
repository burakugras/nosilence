// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PairingMessage } from '../api/identity'
import {
  Pairing,
  identityPublic,
  initSync,
  newIdentitySecret,
} from '../e2ee/mls-pkg/nosilence_mls.js'
import { startUserLive } from '../gateway/userLive'
import { fromBase64, toBase64 } from './base64'
import { identitySecret, identityState, settleIdentity } from './identity'
import {
  answerPairing,
  applyPairingMessage,
  cancelPairing,
  confirmPairing,
  resetPairingForTests,
  setPairingApiForTests,
  startPairing,
  usePairing,
} from './pairing'

let identityOnServer: string | null = null
vi.mock('../api/identity', () => ({
  myIdentity: () => Promise.resolve(identityOnServer),
  saveIdentity: () => Promise.resolve(),
  sendPairing: () => Promise.resolve(),
}))

const sent: PairingMessage[] = []
const last = (step: PairingMessage['step']) => sent.filter((m) => m.step === step).at(-1)!
const port = { userId: 'u1', persist: vi.fn(async () => {}), reseal: vi.fn(async () => {}) }
// The view, outside React: the hook's store read through a tiny shim.
let view: ReturnType<typeof usePairing> = null
vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useSyncExternalStore: (subscribe: (l: () => void) => () => void, get: () => unknown) => {
    subscribe(() => (view = get() as typeof view))
    return get()
  },
}))

beforeAll(() => {
  initSync({
    module: readFileSync(new URL('../e2ee/mls-pkg/nosilence_mls_bg.wasm', import.meta.url)),
  })
  usePairing()
})

let secret: Uint8Array
beforeEach(async () => {
  sent.length = 0
  resetPairingForTests()
  setPairingApiForTests({ sendPairing: async (m) => void sent.push(m) })
  secret = newIdentitySecret()
  identityOnServer = toBase64(identityPublic(secret))
})

describe('pairing a new device (ADR 0050)', () => {
  it('the new device gets the identity once the existing one confirms', async () => {
    await settleIdentity(port)
    expect(identityState()).toBe('unconfirmed')

    await startPairing()
    const request = last('request')
    expect(view).toEqual({ role: 'new', phase: 'waiting' })

    // The existing device, played by hand.
    const existing = new Pairing(false)
    await applyPairingMessage({
      pairing: request.pairing,
      step: 'answer',
      data: toBase64(existing.public),
    })
    const reveal = fromBase64(last('reveal').data!)
    existing.setOther(reveal.slice(0, 32), fromBase64(request.data!))
    expect(view).toEqual({ role: 'new', phase: 'compare', emoji: Array.from(existing.emoji()) })

    await applyPairingMessage({
      pairing: request.pairing,
      step: 'identity',
      data: toBase64(existing.sealIdentity(secret)),
    })
    expect(view).toEqual({ role: 'new', phase: 'done' })
    expect(identityState()).toBe('confirmed')
    expect(identitySecret()).toEqual(secret)
    expect(port.persist).toHaveBeenLastCalledWith(secret)
  })

  it("an identity that is not the account's is refused", async () => {
    await settleIdentity(port)
    await startPairing()
    const request = last('request')
    const existing = new Pairing(false)
    await applyPairingMessage({
      pairing: request.pairing,
      step: 'answer',
      data: toBase64(existing.public),
    })
    existing.setOther(fromBase64(last('reveal').data!).slice(0, 32), fromBase64(request.data!))
    await applyPairingMessage({
      pairing: request.pairing,
      step: 'identity',
      data: toBase64(existing.sealIdentity(newIdentitySecret())),
    })
    expect(view).toEqual({ role: 'new', phase: 'failed' })
    expect(identityState()).toBe('unconfirmed')
  })

  it('the existing device sends it only after the user says the emoji match', async () => {
    await settleIdentity(port, secret)
    expect(identityState()).toBe('confirmed')

    const newDevice = new Pairing(true)
    await applyPairingMessage({
      pairing: 'pair-1234',
      step: 'request',
      data: toBase64(newDevice.commitment),
    })
    expect(view).toEqual({ role: 'existing', phase: 'asked' })
    await answerPairing()
    const mine = fromBase64(last('answer').data!)
    newDevice.setOther(mine, undefined)

    await applyPairingMessage({
      pairing: 'pair-1234',
      step: 'reveal',
      data: toBase64(Uint8Array.of(...newDevice.public, ...mine)),
    })
    expect(view).toEqual({
      role: 'existing',
      phase: 'compare',
      emoji: Array.from(newDevice.emoji()),
    })
    expect(sent.some((m) => m.step === 'identity')).toBe(false)

    await confirmPairing()
    expect(newDevice.openIdentity(fromBase64(last('identity').data!))).toEqual(secret)
    expect(view).toEqual({ role: 'existing', phase: 'done' })
  })

  it('a key that does not match its commitment, or an answer from another device, ends it', async () => {
    await settleIdentity(port, secret)
    const newDevice = new Pairing(true)
    const swapped = new Pairing(true)
    await applyPairingMessage({
      pairing: 'pair-1',
      step: 'request',
      data: toBase64(newDevice.commitment),
    })
    await answerPairing()
    const mine = fromBase64(last('answer').data!)
    await applyPairingMessage({
      pairing: 'pair-1',
      step: 'reveal',
      data: toBase64(Uint8Array.of(...swapped.public, ...mine)),
    })
    expect(view).toBeNull()
    expect(last('cancel').pairing).toBe('pair-1')

    await applyPairingMessage({
      pairing: 'pair-2',
      step: 'request',
      data: toBase64(newDevice.commitment),
    })
    await answerPairing()
    await applyPairingMessage({
      pairing: 'pair-2',
      step: 'reveal',
      data: toBase64(Uint8Array.of(...newDevice.public, ...new Pairing(false).public)),
    })
    expect(view).toBeNull()

    // Not me: cancelled.
    await applyPairingMessage({
      pairing: 'pair-3',
      step: 'request',
      data: toBase64(newDevice.commitment),
    })
    await cancelPairing()
    expect(last('cancel').pairing).toBe('pair-3')
    expect(view).toBeNull()
  })

  it('asks only once answers can reach it, and not when cancelled before that', async () => {
    let emit: (event: 'joined', payload: null) => void = () => {}
    const stop = startUserLive('u1', (_, onEvent) => {
      emit = onEvent
      return () => {}
    })
    const first = startPairing()
    await vi.waitFor(() => expect(view).toEqual({ role: 'new', phase: 'waiting' }))
    expect(sent).toEqual([])
    await cancelPairing()
    const second = startPairing()
    await vi.waitFor(() => expect(view).toEqual({ role: 'new', phase: 'waiting' }))
    emit('joined', null)
    await Promise.all([first, second])
    expect(sent.filter((m) => m.step === 'request')).toHaveLength(1)
    stop()
  })

  it('an unconfirmed device does not answer requests', async () => {
    await settleIdentity(port)
    await applyPairingMessage({
      pairing: 'pair-9',
      step: 'request',
      data: toBase64(new Pairing(true).commitment),
    })
    expect(view).toBeNull()
  })
})

describe('a pairing takes one answer, and one request at a time (ADR 0208)', () => {
  it('a second answer, while the first is being told, changes nothing', async () => {
    await settleIdentity(port)
    // The server decides how long sending takes: here, until it is let go.
    let letGo = () => {}
    setPairingApiForTests({
      sendPairing: (m) => {
        sent.push(m)
        return m.step === 'reveal' ? new Promise<void>((r) => (letGo = r)) : Promise.resolve()
      },
    })
    await startPairing()
    const request = last('request')
    const first = new Pairing(false)
    const searched = new Pairing(false)
    const answer = (p: Pairing) =>
      applyPairingMessage({
        pairing: request.pairing,
        step: 'answer',
        data: toBase64(p.public),
      })
    const going = answer(first)
    await vi.waitFor(() => expect(last('reveal')).toBeDefined())
    void answer(searched)
    letGo()
    await going
    first.setOther(fromBase64(last('reveal').data!).slice(0, 32), fromBase64(request.data!))
    expect(view).toMatchObject({ phase: 'compare', emoji: Array.from(first.emoji()) })
    expect(sent.filter((m) => m.step === 'reveal')).toHaveLength(1)
  })

  it('the encryption module takes one answer too', () => {
    const asking = new Pairing(true)
    asking.setOther(new Pairing(false).public, undefined)
    expect(() => asking.setOther(new Pairing(false).public, undefined)).toThrow()
  })

  it('a button pressed twice answers once', async () => {
    await settleIdentity(port, secret)
    const device = new Pairing(true)
    await applyPairingMessage({
      pairing: 'pair-twice',
      step: 'request',
      data: toBase64(device.commitment),
    })
    await Promise.all([answerPairing(), answerPairing()])
    expect(sent.filter((m) => m.step === 'answer')).toHaveLength(1)
  })

  it('a new device that was reloaded can ask again; a request left open goes', async () => {
    vi.useFakeTimers()
    try {
      await settleIdentity(port, secret)
      const ask = (pairing: string) =>
        applyPairingMessage({
          pairing,
          step: 'request',
          data: toBase64(new Pairing(true).commitment),
        })
      await ask('pair-before')
      await ask('pair-after')
      await answerPairing()
      expect(last('answer').pairing).toBe('pair-after')
      // One being compared is not pushed aside.
      await ask('pair-third')
      expect(sent.filter((m) => m.step === 'answer')).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(3 * 60_000)
      expect(view).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
