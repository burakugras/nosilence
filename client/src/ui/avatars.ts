// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Profile pictures (ADR 0017). The server sends a version number next to
 * people; the picture itself is loaded once per version with the user's
 * credentials (the desktop app cannot put its token on an <img> address) and
 * kept as an object URL for this session.
 *
 * The newest version heard for a person (presence, the user's own changes) wins
 * over the one a message or a list carried, so a new picture shows everywhere.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { fetchBlob } from '../api/http'
import { rememberLooks } from './looks'

type Entry = { url?: string; loading: boolean }

const pictures = new Map<string, Entry>()
const latest = new Map<string, number | null>()
const listeners = new Set<() => void>()
let tick = 0

function changed() {
  tick += 1
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Records the newest picture version heard for people (null: they removed
 * it), and their look (ADR 0160).
 */
export function rememberAvatars(
  people: { id: string; avatar?: number | null; look?: string | null }[],
) {
  rememberLooks(people)
  let any = false
  for (const { id, avatar } of people) {
    if (avatar === undefined || latest.get(id) === avatar) continue
    latest.set(id, avatar)
    any = true
  }
  if (any) changed()
}

/** Whose picture: a person's, a webhook's (ADR 0123) or a community's (ADR 0159). */
export type PictureOf = 'user' | 'webhook' | 'community'

const addressOf = (of: PictureOf, id: string) =>
  of === 'community' ? `/api/communities/${id}/picture` : `/api/${of}s/${id}/avatar`

const keyOf = (of: PictureOf, id: string, version: number) =>
  of === 'user' ? `${id}:${version}` : `${of}:${id}:${version}`

function load(of: PictureOf, id: string, version: number) {
  const key = keyOf(of, id, version)
  if (pictures.has(key)) return
  pictures.set(key, { loading: true })
  void fetchBlob(`${addressOf(of, id)}?v=${version}`).then((blob) => {
    pictures.set(key, {
      loading: false,
      url: blob && blob.type === 'image/webp' ? URL.createObjectURL(blob) : undefined,
    })
    changed()
  })
}

/**
 * The address of a person's picture to show, or undefined (no picture, not
 * loaded yet, or not allowed): the initial is shown then.
 */
export function useAvatarSrc(
  id: string,
  version: number | null | undefined,
  of: PictureOf = 'user',
): string | undefined {
  useSyncExternalStore(subscribe, () => tick)
  const current = of === 'user' && latest.has(id) ? latest.get(id) : version
  useEffect(() => {
    if (current) load(of, id, current)
  }, [of, id, current])
  return current ? pictures.get(keyOf(of, id, current))?.url : undefined
}

/** Tests: forget everything. */
export function resetAvatarsForTests() {
  for (const { url } of pictures.values()) if (url) URL.revokeObjectURL(url)
  pictures.clear()
  latest.clear()
  changed()
}
