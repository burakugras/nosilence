// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The word filter (ADR 0053): a community's list of words, sealed with its key
 * by a moderator's app. The server keeps it but cannot read it; the members'
 * apps open it and apply it. The sender's app keeps back a message with a
 * listed word; the others' apps hide one that comes through anyway and report
 * it. Matching is in `./match`.
 */
import { useSyncExternalStore } from 'react'
import { getCommunity, type SealedFilter } from '../api/communities'
import { openText, sealMessage } from '../keys/sealedMessages'
import { compileFilter, type Match } from './match'

/** What the list is sealed for: nothing else can open it as a message. */
const where = (communityId: string) => `word-filter|${communityId}`
const place = (id: string) => ({ kind: 'community' as const, id })

/** Seals a list for the community, with its current key. */
export async function sealWords(communityId: string, words: string[]): Promise<SealedFilter> {
  const { ciphertext, key_version } = await sealMessage(
    place(communityId),
    where(communityId),
    words.join('\n'),
  )
  return { ciphertext, key_version }
}

/** Opens a sealed list; null if this device cannot (yet). */
export async function openWords(communityId: string, sealed: SealedFilter) {
  const text = await openText(place(communityId), where(communityId), sealed)
  return text === null ? null : text.split('\n').filter(Boolean)
}

// Each community's list as this app knows it.
type Entry = {
  sealed: SealedFilter | null
  /** null while being opened, or when this device cannot open it. */
  words: string[] | null
  match: Match
}
const NONE: Match = () => null
const filters = new Map<string, Entry>()
const loading = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()
let version = 0

function changed() {
  version++
  for (const l of listeners) l()
}

const same = (a: SealedFilter | null, b: SealedFilter | null) =>
  a?.ciphertext === b?.ciphertext && a?.key_version === b?.key_version

/**
 * The community's sealed list, as the server sent it (with the community, or
 * in a `word_filter_changed` event): opened here and kept.
 */
export function noteWordFilter(communityId: string, sealed: SealedFilter | null) {
  const known = filters.get(communityId)
  if (known && same(known.sealed, sealed)) return
  if (!sealed) {
    filters.set(communityId, { sealed: null, words: [], match: NONE })
    return changed()
  }
  filters.set(communityId, { sealed, words: null, match: NONE })
  changed()
  void openWords(communityId, sealed)
    .catch(() => null)
    .then((words) => {
      // A newer list may have come meanwhile.
      if (filters.get(communityId)?.sealed !== sealed) return
      filters.set(communityId, {
        sealed,
        words,
        match: words ? compileFilter(words) : NONE,
      })
      changed()
    })
}

/** Loads the list of a community not on screen (for notifications), once. */
export function loadWordFilter(communityId: string): Promise<void> {
  if (filters.has(communityId)) return Promise.resolve()
  let pending = loading.get(communityId)
  if (!pending) {
    pending = getCommunity(communityId)
      .then(({ community }) => noteWordFilter(communityId, community.word_filter ?? null))
      .catch(() => undefined)
    loading.set(communityId, pending)
  }
  return pending
}

/** The listed entry `text` has in the community, or null. */
export const filteredWord = (communityId: string, text: string) =>
  filters.get(communityId)?.match(text) ?? null

/** The community's list and its matcher, for screens. */
export function useWordFilter(communityId: string | undefined) {
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
  )
  const entry = communityId ? filters.get(communityId) : undefined
  return { words: entry?.words ?? null, match: entry?.match ?? NONE, sealed: entry?.sealed }
}

export function resetWordFiltersForTests() {
  filters.clear()
  loading.clear()
  changed()
}
