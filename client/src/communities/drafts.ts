// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is being written in each channel, conversation and thread, kept while
 * the app is open so moving between them loses nothing (ADR 0158). In memory
 * only, like the messages themselves (ADR 0080): never on the disk, never on
 * the server. Signing out forgets everything.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { Message } from '../api/messages'
import { holdPage } from './onTheWay'
import type { Recording } from '../voiceMessages/recorder'

export type Draft = {
  text: string
  /** The message being answered (ADR 0021). */
  replyTo: Message | null
  /** Files waiting to go with it (ADR 0027). */
  files: File[]
  /** A voice message recorded here and not sent yet (ADR 0206). */
  voice?: Recording
}

const EMPTY: Draft = { text: '', replyTo: null, files: [] }
const drafts = new Map<string, Draft>()
const listeners = new Set<() => void>()
// The places with something written, for the lists: the same set until that
// changes, so typing does not draw them again.
let written: ReadonlySet<string> = new Set()
// Where a voice message waits: closing the page asks first.
const voices = new Map<string, () => void>()

const hasWords = (d: Draft | undefined) =>
  !!d && (d.text.trim() !== '' || d.files.length > 0 || !!d.voice)

/** Where a draft belongs: a channel or conversation, or a thread in one. */
export const draftKey = (channelId: string, thread?: string) =>
  thread ? `${channelId}:thread:${thread}` : channelId

export const draftOf = (key: string): Draft => drafts.get(key) ?? EMPTY

export function changeDraft(key: string, change: (d: Draft) => Partial<Draft>) {
  const before = draftOf(key)
  const next = { ...before, ...change(before) }
  if (
    next.text === before.text &&
    next.replyTo === before.replyTo &&
    next.files === before.files &&
    next.voice === before.voice
  )
    return
  if (next.text === '' && !next.replyTo && next.files.length === 0 && !next.voice)
    drafts.delete(key)
  else drafts.set(key, next)
  if (hasWords(next) !== written.has(key)) {
    const places = new Set(written)
    if (hasWords(next)) places.add(key)
    else places.delete(key)
    written = places
  }
  if (!!next.voice !== voices.has(key)) {
    voices.get(key)?.()
    voices.delete(key)
    if (next.voice) voices.set(key, holdPage())
  }
  listeners.forEach((l) => l())
}

/** Signing out, and between tests. */
export function forgetDrafts() {
  drafts.clear()
  voices.forEach((letGo) => letGo())
  voices.clear()
  written = new Set()
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

type Change<T> = T | ((now: T) => T)
const changed = <T>(change: Change<T>, now: T) =>
  typeof change === 'function' ? (change as (now: T) => T)(now) : change

/** A place's draft, with setters that work like `useState`'s. */
export function useDraft(key: string) {
  const draft = useSyncExternalStore(
    subscribe,
    useCallback(() => draftOf(key), [key]),
  )
  const setters = useMemo(
    () => ({
      setText: (c: Change<string>) => changeDraft(key, (d) => ({ text: changed(c, d.text) })),
      setReplyTo: (c: Change<Message | null>) =>
        changeDraft(key, (d) => ({ replyTo: changed(c, d.replyTo) })),
      setFiles: (c: Change<File[]>) => changeDraft(key, (d) => ({ files: changed(c, d.files) })),
      setVoice: (c: Change<Recording | undefined>) =>
        changeDraft(key, (d) => ({ voice: changed(c, d.voice) })),
    }),
    [key],
  )
  return { ...draft, ...setters, key }
}

/** The channels and conversations with something written and not sent. */
export const useDraftPlaces = () => useSyncExternalStore(subscribe, () => written)
