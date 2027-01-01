// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * A community's own sound effects (ADR 0052, part 2), like its emoji (ADR
 * 0038): the sound, made again on the device as a short WAV, is encrypted
 * with a new key and put in the store; its name, emoji and that key are
 * sealed with the community's key. The server sees only an id and a size.
 *
 * In a call a community sound is `c:<id>`. Each device downloads, decrypts
 * and decodes it once, when the call starts or the first time it is played.
 */
import { useEffect, useSyncExternalStore } from 'react'
import {
  createSoundUpload,
  deleteSound,
  finishSound,
  listSounds,
  type WireSound,
} from '../api/sounds'
import { encrypt, open as openFile, putInStore, type AttachmentMeta } from '../attachments/files'
import { openSealed, sealMessage } from '../keys/sealedMessages'
import { decodeForPlaying } from './effects'
import { SoundTooShort, toWav } from './wav'

export type CommunitySound = { id: string; name: string; emoji: string; file: AttachmentMeta }

export const MAX_NAME = 24
const place = (communityId: string) => ({ kind: 'community' as const, id: communityId })
const where = (id: string) => `sound:${id}`

/** One emoji (a single picture, flags and skin tones included). */
export function isOneEmoji(text: string) {
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]
  return parts.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)
}

/** Why a name and emoji cannot be used, if they cannot. */
export function soundProblem(name: string, emoji: string) {
  if (!name.trim()) return t('soundboard.giveTheSoundAName')
  if (name.trim().length > MAX_NAME)
    return t('soundboard.useAtMostCharacters', { MAXNAME: MAX_NAME })
  if (!isOneEmoji(emoji)) return t('soundboard.pickOneEmojiForIt')
  return undefined
}

// ---- The store: each community's sounds, opened ----

type Entry = { list: CommunitySound[]; max: number; loaded: boolean; failed?: boolean }
const EMPTY: Entry = { list: [], max: 24, loaded: false }
const entries = new Map<string, Entry>()
const loading = new Map<string, number>()
let loads = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

async function openSound(communityId: string, wire: WireSound): Promise<CommunitySound | null> {
  const sealed = await openSealed(place(communityId), where(wire.id), wire)
  const file = sealed?.files[0]
  if (!sealed || !file) return null
  try {
    const { n, e } = JSON.parse(sealed.text) as { n?: unknown; e?: unknown }
    if (typeof n !== 'string' || typeof e !== 'string' || soundProblem(n, e)) return null
    return { id: wire.id, name: n, emoji: e, file: { ...file, url: wire.url } }
  } catch {
    return null
  }
}

/** Loads (again) the community's sounds. */
export function reloadCommunitySounds(communityId: string): Promise<void> {
  const run = ++loads
  loading.set(communityId, run)
  return (async () => {
    const { sounds, max } = await listSounds(communityId)
    const opened = await Promise.all(sounds.map((w) => openSound(communityId, w).catch(() => null)))
    if (loading.get(communityId) !== run) return
    entries.set(communityId, {
      list: opened.filter((s): s is CommunitySound => !!s),
      max,
      loaded: true,
    })
    notify()
  })().catch(() => {
    if (loading.get(communityId) !== run) return
    // To be asked for again; what was here before stays (ADR 0210).
    loading.delete(communityId)
    const before = entries.get(communityId) ?? EMPTY
    if (!before.loaded) entries.set(communityId, { ...before, failed: true })
    notify()
  })
}

export const communitySoundsNow = (communityId: string) => entries.get(communityId)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The community's sounds (loaded the first time asked). */
export function useCommunitySounds(communityId: string | undefined): Entry {
  const entry = useSyncExternalStore(subscribe, () =>
    communityId ? (entries.get(communityId) ?? EMPTY) : EMPTY,
  )
  useEffect(() => {
    if (communityId && !entries.get(communityId)?.loaded && !loading.has(communityId))
      void reloadCommunitySounds(communityId)
  }, [communityId])
  return entry
}

// ---- Ready to play: downloaded, decrypted, decoded, kept for the session ----

const decoded = new Map<string, Promise<AudioBuffer | undefined>>()

export function soundBuffer(sound: CommunitySound): Promise<AudioBuffer | undefined> {
  let buffer = decoded.get(sound.id)
  if (!buffer) {
    buffer = (async () => {
      const link = await openFile(sound.file)
      return decodeForPlaying(await (await fetch(link)).arrayBuffer())
    })()
    buffer.catch(() => decoded.delete(sound.id))
    decoded.set(sound.id, buffer)
  }
  return buffer
}

/** Before the call needs them: the list, then every sound in it. */
export async function prepareCommunitySounds(communityId: string) {
  await reloadCommunitySounds(communityId)
  for (const s of entries.get(communityId)?.list ?? []) void soundBuffer(s).catch(() => undefined)
}

// ---- Adding and deleting (owner and moderators) ----

async function seal(
  communityId: string,
  id: string,
  name: string,
  emoji: string,
  file: AttachmentMeta,
) {
  const text = JSON.stringify({ n: name, e: emoji })
  const { ciphertext, key_version } = await sealMessage(place(communityId), where(id), text, [file])
  return { ciphertext, key_version }
}

export async function addCommunitySound(
  communityId: string,
  audio: File,
  name: string,
  emoji: string,
) {
  let made: { wav: ArrayBuffer; seconds: number }
  try {
    made = await toWav(audio)
  } catch (e) {
    throw new Error(e instanceof SoundTooShort ? e.message : t('soundboard.notASound'))
  }
  const { cipher, key, iv } = await encrypt(made.wav)
  const { id, upload_url } = await createSoundUpload(communityId, cipher.byteLength)
  await putInStore(upload_url, cipher)
  const file: AttachmentMeta = {
    id,
    name: `${name.trim()}.wav`,
    type: 'audio/wav',
    size: made.wav.byteLength,
    key,
    iv,
    duration: Math.round(made.seconds * 10) / 10,
  }
  await finishSound(communityId, id, await seal(communityId, id, name.trim(), emoji, file))
  await reloadCommunitySounds(communityId)
}

export async function removeCommunitySound(communityId: string, sound: CommunitySound) {
  await deleteSound(communityId, sound.id)
  decoded.delete(sound.id)
  await reloadCommunitySounds(communityId)
}
