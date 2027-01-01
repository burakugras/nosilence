// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What would be lost if the page closed now (ADR 0206): a message on its way,
 * with its files, and a voice message being recorded or not sent yet. In the
 * browser it asks before it closes; the desktop app lets messages on their
 * way arrive before it quits or restarts into an update.
 */
import { beforeQuit } from '../platform'

/** An update does not wait longer than this for messages. */
const WAIT_MS = 10_000

const sending = new Set<Promise<unknown>>()
const held = new Set<object>()

const ask = (e: BeforeUnloadEvent) => e.preventDefault()
function guard() {
  if (sending.size + held.size > 0) window.addEventListener('beforeunload', ask)
  else window.removeEventListener('beforeunload', ask)
}

let waits = false

/** A message on its way, until `work` ends. */
export function onTheWay<T>(work: Promise<T>): Promise<T> {
  if (!waits) {
    waits = true
    beforeQuit(() =>
      Promise.race([
        Promise.allSettled(sending),
        new Promise((resolve) => setTimeout(resolve, WAIT_MS)),
      ]),
    )
  }
  sending.add(work)
  guard()
  const done = () => {
    sending.delete(work)
    guard()
  }
  work.then(done, done)
  return work
}

/** Something that is only here; the function it returns says it no longer matters. */
export function holdPage(): () => void {
  const it = {}
  held.add(it)
  guard()
  return () => {
    held.delete(it)
    guard()
  }
}

/** Signing out: whoever leaves is not asked. */
export function letPageGo() {
  sending.clear()
  held.clear()
  guard()
}
