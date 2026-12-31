// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Watching a video together in a call (ADR 0127). One person (the host)
 * plays a video; everyone else in the call plays the same video on their own
 * device, following the host's play, pause and position. Only small messages
 * travel, as encrypted data messages of the call (like sound effects, ADR
 * 0052): what is played, whether it plays and where it is.
 *
 * The video comes either from each person's own copy (a file on their
 * device, matched by its length) or from a video already sent in a channel
 * or conversation (its download link and key travel in the message, so
 * anyone in the call can open it).
 *
 * The host's messages are the truth: a session is taken only from the person
 * it names as host (LiveKit authenticates who sent a message). It ends when
 * the host stops it, leaves the call or goes silent.
 */
import { useSyncExternalStore } from 'react'
import type { AttachmentMeta } from '../attachments/files'
import { onCallChange } from '../voice/call'
import { stopWatching } from '../voice/screenShare'

export const WATCH_TOPIC = 'nosilence.watch'
/** The host repeats the session this often, for late joiners and drift. */
export const HEARTBEAT_MS = 5000
/** Without a word from the host this long, the session is over. */
export const SILENT_MS = 16_000
/** A video that has played this long is not replaced by another's (ADR 0204). */
export const SETTLED_MS = 10_000
/** A viewer further than this from the host jumps to the host's position. */
export const DRIFT_S = 1
/** Paused, everyone looks at one picture: nothing plays on to catch up with. */
export const PAUSED_DRIFT_S = 0.1
/** Two files whose lengths differ by more than this are not the same video. */
export const LENGTH_TOLERANCE_S = 1.5

export type WatchSource =
  | { kind: 'file'; name: string; size: number; duration: number }
  | { kind: 'attachment'; meta: AttachmentMeta }
  /** A YouTube video (ADR 0128); its title once the host's player knows it. */
  | { kind: 'youtube'; id: string; title?: string }

export type WatchSession = {
  id: string
  host: string
  hostName: string
  source: WatchSource
  playing: boolean
  /** Seconds into the video when the message was sent. */
  position: number
  /** When the host started it (host's clock), to settle two at once. */
  startedAt: number
}

type Message = { v: 1; t: 'session'; session: WatchSession } | { v: 1; t: 'end'; id: string }

type Attached = {
  selfId: string
  /** The user's name in the call, known once connected. */
  selfName: () => string
  /** Someone's name in the call. */
  nameOf?: (identity: string) => string
  send: (data: Uint8Array<ArrayBuffer>) => Promise<void>
}

export type WatchState = {
  session: WatchSession | null
  /** When `session` was last heard (this device's clock, ms). */
  heardAt: number
  /** The user shows the video (else only the voice panel tells it runs). */
  open: boolean
  /** The local link to play (`blob:`), once the user chose or opened it. */
  src: string | null
}

const IDLE: WatchState = { session: null, heardAt: 0, open: false, src: null }

let state: WatchState = IDLE
let attached: Attached | undefined
let heartbeat: number | undefined
let silence: number | undefined
// The host's player, read for each heartbeat.
// Null while it is not ready (a new player taking over, ADR 0127).
let hostPlayer: (() => { playing: boolean; position: number } | null) | undefined
const listeners = new Set<() => void>()

function set(change: Partial<WatchState>) {
  if (change.src !== undefined && state.src && state.src !== change.src && ownsSrc) {
    URL.revokeObjectURL(state.src)
  }
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}
// A file the user chose is ours to release; an opened attachment is kept by
// the attachments' cache for the message list.
let ownsSrc = false
// Since when this session is here (this device's clock), or since the user
// came back to a call that went on without them.
let since = 0

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const isHost = () => !!state.session && state.session.host === attached?.selfId

function send(message: Message) {
  void attached?.send(encoder.encode(JSON.stringify(message))).catch(() => {})
}

function broadcast() {
  const s = state.session
  if (!s || !isHost()) return
  const now = hostPlayer?.() ?? { playing: s.playing, position: hostPosition(s, state.heardAt) }
  const session = { ...s, ...now }
  state = { ...state, session, heardAt: Date.now() }
  listeners.forEach((l) => l())
  send({ v: 1, t: 'session', session })
}

function watchSilence() {
  window.clearTimeout(silence)
  if (!state.session || isHost()) return
  silence = window.setTimeout(() => end(false), SILENT_MS)
}

function end(tell: boolean) {
  const s = state.session
  if (tell && s && isHost()) send({ v: 1, t: 'end', id: s.id })
  window.clearInterval(heartbeat)
  window.clearTimeout(silence)
  heartbeat = undefined
  hostPlayer = undefined
  set({ ...IDLE, src: null })
  ownsSrc = false
}

/** The call connects the store to its data messages; returns what detaches it. */
export function attachWatch(a: Attached) {
  attached = a
  return () => {
    if (attached === a) {
      attached = undefined
      end(false)
    }
  }
}

/** Starts a session as host, with a video the user picked or opened. */
export function startWatch(source: WatchSource, src: string, ownedSrc: boolean, start = 0) {
  if (!attached || (state.session && !isHost())) return false
  if (state.session) end(true)
  stopWatching()
  ownsSrc = ownedSrc
  const session: WatchSession = {
    id: crypto.randomUUID(),
    host: attached.selfId,
    hostName: attached.selfName(),
    source,
    playing: true,
    position: start,
    startedAt: Date.now(),
  }
  since = Date.now()
  set({ session, heardAt: since, open: true, src })
  send({ v: 1, t: 'session', session })
  heartbeat = window.setInterval(broadcast, HEARTBEAT_MS)
  return true
}

/** The host's player says how to read it; changes are sent at once. */
export function setHostPlayer(
  read: (() => { playing: boolean; position: number } | null) | undefined,
) {
  hostPlayer = read
}

/** The host's YouTube player found the title: everyone shows it. */
export function setSourceTitle(title: string) {
  const s = state.session
  if (!s || !isHost() || s.source.kind !== 'youtube' || s.source.title === title) return
  state = { ...state, session: { ...s, source: { ...s.source, title } } }
  broadcast()
}

/** The host played, paused or moved: everyone follows now, not at the next beat. */
export const hostChanged = () => broadcast()

/** The host ends it for everyone. */
export const stopWatch = () => end(true)

/** A viewer shows or hides the video; showing it stops watching a screen. */
export function openWatch(open: boolean) {
  if (!state.session) return
  if (open) stopWatching()
  set({ open })
}

/** A viewer's own copy or the opened attachment, ready to play. */
export function setWatchSrc(src: string, owned: boolean) {
  if (!state.session) return
  set({ src })
  ownsSrc = owned
}

/** A message from the call. */
export function receiveWatch(data: Uint8Array, from: string | undefined) {
  if (!from || !attached || from === attached.selfId) return
  let message: Message
  try {
    message = JSON.parse(decoder.decode(data)) as Message
  } catch {
    return
  }
  if (message?.v !== 1) return
  const current = state.session
  if (message.t === 'end') {
    if (current && current.id === message.id && current.host === from) end(false)
    return
  }
  if (message.t !== 'session' || !validSession(message.session)) return
  // Only the host speaks for a session, under their name in this call.
  if (message.session.host !== from) return
  const next = { ...message.session, hostName: nameFor(from, message.session.hostName) }
  // Nor under the number of someone else's.
  if (current && current.id === next.id && current.host !== from) return
  if (current && current.id !== next.id) {
    // Two started at once: the earlier one stays, the other host stops. When
    // each began is their own word, so it counts only at the beginning.
    const earlier =
      Date.now() - since > SETTLED_MS ||
      current.startedAt < next.startedAt ||
      (current.startedAt === next.startedAt && current.id < next.id)
    if (earlier) {
      if (isHost()) broadcast()
      return
    }
    end(false)
  }
  const fresh = !current || current.id !== next.id
  set({
    session: next,
    heardAt: Date.now(),
    ...(fresh ? { open: true, src: null } : {}),
  })
  if (fresh) {
    ownsSrc = false
    since = Date.now()
  }
  watchSilence()
}

/** A name as the call has it; what a message says only when it has none. */
const nameFor = (identity: string, said: string) =>
  attached?.nameOf?.(identity) || said.slice(0, 64)

/**
 * Someone joined the call: the host tells them what plays, without waiting.
 * `alone`: nobody else was there (or the user themselves came back), so what
 * plays here has not settled for the others.
 */
export const someoneJoined = (alone = false) => {
  if (alone) since = Date.now()
  if (isHost()) broadcast()
}

/** Someone left: if it was the host, the session is over. */
export function someoneLeft(identity: string) {
  if (state.session && state.session.host === identity && !isHost()) end(false)
}

function validSession(s: unknown): s is WatchSession {
  if (!s || typeof s !== 'object') return false
  const v = s as Partial<WatchSession>
  const src = v.source as Partial<WatchSource> | undefined
  const sourceOk =
    !!src &&
    ((src.kind === 'file' &&
      typeof src.name === 'string' &&
      typeof src.size === 'number' &&
      typeof src.duration === 'number' &&
      Number.isFinite(src.duration)) ||
      (src.kind === 'attachment' &&
        !!src.meta &&
        typeof src.meta.id === 'string' &&
        typeof src.meta.url === 'string' &&
        typeof src.meta.key === 'string' &&
        typeof src.meta.iv === 'string' &&
        typeof src.meta.type === 'string') ||
      (src.kind === 'youtube' &&
        typeof src.id === 'string' &&
        /^[A-Za-z0-9_-]{11}$/.test(src.id) &&
        (src.title === undefined || typeof src.title === 'string')))
  return (
    sourceOk &&
    typeof v.id === 'string' &&
    typeof v.host === 'string' &&
    typeof v.hostName === 'string' &&
    typeof v.playing === 'boolean' &&
    typeof v.position === 'number' &&
    Number.isFinite(v.position) &&
    v.position >= 0 &&
    typeof v.startedAt === 'number'
  )
}

/**
 * Where the host's video is now, from the last message: its position plus
 * the time since, while playing.
 */
export function hostPosition(s: WatchSession, heardAt: number, now = Date.now()) {
  return s.playing ? s.position + Math.max(0, now - heardAt) / 1000 : s.position
}

/** Whether a viewer's file is the host's video: the same size, or the same length. */
export function sameVideo(
  source: Extract<WatchSource, { kind: 'file' }>,
  file: { size: number },
  duration: number,
) {
  return file.size === source.size || Math.abs(duration - source.duration) <= LENGTH_TOLERANCE_S
}

// A call ending (or a new one) ends the session.
onCallChange(() => end(false))

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useWatch = () => useSyncExternalStore(subscribe, () => state)
export const getWatch = () => state
export const amHost = isHost

/** Tests: everything back to the start. */
export function resetWatchForTests() {
  end(false)
  attached = undefined
}
