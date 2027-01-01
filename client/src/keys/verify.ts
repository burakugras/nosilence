// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Verifying a person (ADR 0050), usually while in a call with them: both
 * screens show seven emoji and the two people read them to each other. The
 * exchange is pairing's (a commitment first, so nobody in the middle can
 * search for matching emoji), with both identity keys bound in: if the
 * server gave either side a false key, the emoji differ. Each side that says
 * they match records the other's key, signed with its own identity key.
 *
 * Asker: request (commitment) → answer (the other's key) → reveal (both
 * keys) → done or cancel.
 */
import { useSyncExternalStore } from 'react'
import { identityKeysOf, sendVerify, type VerifyEvent, type VerifyMessage } from '../api/identity'
import type { Pairing } from '../e2ee/mls-pkg/nosilence_mls'
import { loadWasm } from '../e2ee/wasm'
import { onUserEvent, whenUserLive } from '../gateway/userLive'
import { fromBase64, toBase64 } from './base64'
import { identitySecret, publicOf } from './identity'
import { recordVerified } from './verified'

export type Peer = { id: string; name: string }

export type VerifyView = {
  peer: Peer
  role: 'asker' | 'answerer'
  phase: 'waiting' | 'asked' | 'compare' | 'verified' | 'mismatch' | 'failed'
  emoji?: number[]
  /** The other person said the emoji match too. */
  theyConfirmed?: boolean
  /** Why it failed, for the screen. */
  reason?: 'no identity' | 'unconfirmed' | 'cancelled' | 'timeout'
} | null

const WAIT_MS = 2 * 60_000

type Active = {
  id: string
  peer: Peer
  role: 'asker' | 'answerer'
  pairing?: Pairing
  commitment?: Uint8Array
  /** Identity keys (Base64): mine, and the one the server gave for the peer. */
  myKey?: string
  peerKey?: string
  timer?: ReturnType<typeof setTimeout>
  /** Taken up: an answer is on its way, or one was taken. Only one is (ADR 0208). */
  answered?: boolean
}

let view: VerifyView = null
let active: Active | undefined
const listeners = new Set<() => void>()

const api = { identityKeysOf, sendVerify }

/** Tests only: other calls to the server. */
export function setVerifyApiForTests(next: Partial<typeof api>) {
  Object.assign(api, next)
}

function show(next: VerifyView) {
  view = next
  listeners.forEach((l) => l())
}

export const useVerify = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => view,
  )

function end(next: VerifyView = null) {
  if (active?.timer) clearTimeout(active.timer)
  active?.pairing?.free()
  active = undefined
  show(next)
}

function send(step: VerifyMessage['step'], data?: Uint8Array) {
  if (!active) return Promise.resolve()
  return api.sendVerify(active.peer.id, {
    verification: active.id,
    step,
    data: data && toBase64(data),
  })
}

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** What both sides bind into the emoji: the asker's key, then the answerer's. */
function context(a: Active) {
  const [asker, answerer] = a.role === 'asker' ? [a.myKey!, a.peerKey!] : [a.peerKey!, a.myKey!]
  return Uint8Array.of(...fromBase64(asker), ...fromBase64(answerer))
}

async function keys(a: Active) {
  const secret = identitySecret()
  if (!secret) return 'unconfirmed' as const
  const theirs = (await api.identityKeysOf([a.peer.id]))[a.peer.id]
  if (!theirs) return 'no identity' as const
  a.myKey = await publicOf(secret)
  a.peerKey = theirs
  return null
}

function arm(a: Active) {
  a.timer = setTimeout(() => {
    void send('cancel').catch(() => undefined)
    end({ peer: a.peer, role: a.role, phase: 'failed', reason: 'timeout' })
  }, WAIT_MS)
}

/** Starts verifying `peer`; they see a request on their devices. */
export async function startVerify(peer: Peer) {
  if (active) await send('cancel').catch(() => undefined)
  end()
  const a: Active = { id: randomId(), peer, role: 'asker' }
  active = a
  const problem = await keys(a)
  // Another was started meanwhile (pressed twice), or this one was stopped.
  if (active !== a) return
  if (problem) return end({ peer, role: 'asker', phase: 'failed', reason: problem })
  const { Pairing } = await loadWasm()
  if (active !== a) return
  a.pairing = new Pairing(true)
  arm(a)
  show({ peer, role: 'asker', phase: 'waiting' })
  await whenUserLive()
  if (active === a) await send('request', a.pairing.commitment)
}

/** The other person asked; the user goes on. */
export async function answerVerify() {
  const a = active
  if (a?.role !== 'answerer' || a.answered) return
  a.answered = true
  const problem = await keys(a)
  if (active !== a) return
  if (problem) {
    await send('cancel')
    return end({ peer: a.peer, role: 'answerer', phase: 'failed', reason: problem })
  }
  const { Pairing } = await loadWasm()
  if (active !== a) return
  a.pairing = new Pairing(false)
  await send('answer', a.pairing.public)
}

/** The user heard the same emoji: record the other's key. */
export async function confirmVerify() {
  const a = active
  if (!a?.peerKey || view?.phase !== 'compare') return
  await recordVerified(a.peer.id, a.peerKey)
  await send('done')
  if (a.timer) clearTimeout(a.timer)
  show({ ...view, phase: 'verified' })
}

/** The emoji differ: someone may be in the middle. */
export async function rejectVerify() {
  const a = active
  if (!a) return
  await send('cancel').catch(() => undefined)
  end({ peer: a.peer, role: a.role, phase: 'mismatch' })
}

/** Stops whatever is going on. */
export async function cancelVerify() {
  if (active) await send('cancel').catch(() => undefined)
  end()
}

export const closeVerify = () => end()

export async function applyVerifyEvent(event: VerifyEvent) {
  const data = event.data ? fromBase64(event.data) : undefined
  const peer = { id: event.from, name: event.from_name }
  if (event.step === 'request') {
    if (!data) return
    // One nobody took up yet makes way for the same person's next: their app
    // was loaded again.
    if (active && (active.role === 'asker' || active.answered || active.peer.id !== peer.id)) return
    if (!identitySecret()) {
      // This device cannot vouch; the person may verify from a confirmed one.
      return
    }
    end()
    active = { id: event.verification, peer, role: 'answerer', commitment: data }
    arm(active)
    show({ peer, role: 'answerer', phase: 'asked' })
    return
  }
  const a = active
  if (!a || a.id !== event.verification || a.peer.id !== event.from) return
  try {
    if (event.step === 'cancel') {
      if (view?.phase === 'verified') return end(view)
      return end({ peer, role: a.role, phase: 'failed', reason: 'cancelled' })
    }
    if (event.step === 'done' && view) return show({ ...view, theyConfirmed: true })
    if (!a.pairing || !data) return
    if (event.step === 'answer' && a.role === 'asker' && !a.answered) {
      // Closed before the reveal is sent: see pairing.ts.
      a.answered = true
      a.pairing.setOther(data, undefined)
      await send('reveal', Uint8Array.of(...a.pairing.public, ...data))
      if (active !== a) return
      show({
        peer: a.peer,
        role: a.role,
        phase: 'compare',
        emoji: Array.from(a.pairing.emojiWith(context(a))),
      })
    }
    if (event.step === 'reveal' && a.role === 'answerer' && data.length === 64) {
      const mine = a.pairing.public
      if (!data.slice(32).every((b, i) => b === mine[i])) return end()
      a.pairing.setOther(data.slice(0, 32), a.commitment)
      show({
        peer,
        role: 'answerer',
        phase: 'compare',
        emoji: Array.from(a.pairing.emojiWith(context(a))),
      })
    }
  } catch {
    await send('cancel').catch(() => undefined)
    end({ peer, role: a.role, phase: 'mismatch' })
  }
}

onUserEvent((event, payload) => {
  if (event === 'verify') void applyVerifyEvent(payload as VerifyEvent)
})

/** Tests only. */
export function resetVerifyForTests() {
  end()
}
