// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The user's scheduled messages (ADR 0121), opened. They follow the user's
 * other devices through `scheduled_changed`. One held because its place's
 * key changed (`held: "key"`) is sealed again here with the current key and
 * put back; the server then sends it at once.
 */
import { useMemo, useSyncExternalStore } from 'react'
import { ApiError } from '../api/http'
import type { Place } from '../api/groupKeys'
import { makeOnce } from '../api/makeOnce'
import {
  createScheduled,
  deleteScheduled,
  listScheduled,
  sendScheduledNow,
  updateScheduled,
  type ScheduledChange,
  type ScheduledWire,
} from '../api/scheduled'
import { onUserEvent } from '../gateway/userLive'
import { t } from '../i18n'
import type { sealMessage } from '../keys/sealedMessages'
import { toast } from '../ui/toasts'

// Sealing is loaded when first needed: a channel's screen shows the bar
// without pulling in the keys.
const keys = () => import('../keys/sealedMessages')
const refreshKeyring = async (place: Place) =>
  (await import('../keys/groupKeys')).refreshKeyring(place)

/** Where a scheduled message goes: the place whose key seals it, and the channel or conversation. */
export type Scheduling = { place: Place; where: string; thread?: string }

export type Scheduled = ScheduledWire & { text: string | null }

/** What goes beside the text: the mentions and the message it answers. */
export type ScheduledExtras = {
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  reply_to?: string | null
}

const SERVER = {
  list: listScheduled,
  create: createScheduled,
  update: updateScheduled,
  sendNow: sendScheduledNow,
  remove: deleteScheduled,
}
export type ScheduledServer = typeof SERVER
let server: ScheduledServer = SERVER

/** Tests: talk to a fake server instead. */
export function setScheduledServerForTests(fake: ScheduledServer | null) {
  server = fake ?? SERVER
}

let items: Scheduled[] = []
const listeners = new Set<() => void>()
const set = (next: Scheduled[]) => {
  items = [...next].sort((a, b) => a.send_at.localeCompare(b.send_at))
  listeners.forEach((l) => l())
}

export function placeOf(s: ScheduledWire): Scheduling | null {
  if (s.conversation_id)
    return { place: { kind: 'conversation', id: s.conversation_id }, where: s.conversation_id }
  if (s.channel_id && s.community_id)
    return {
      place: { kind: 'community', id: s.community_id },
      where: s.channel_id,
      ...(s.thread ? { thread: s.thread } : {}),
    }
  return null
}

async function opened(s: ScheduledWire): Promise<Scheduled> {
  const at = placeOf(s)
  if (!at) return { ...s, text: null }
  const { openText } = await keys()
  return { ...s, text: await openText(at.place, at.where, s).catch(() => null) }
}

/** Seals and sends with the place's current key; once more if it changed meanwhile. */
async function withSealed<T>(
  at: Scheduling,
  text: string,
  act: (sealed: SealedText) => Promise<T>,
) {
  const { sealMessage } = await keys()
  try {
    return await act(await sealMessage(at.place, at.where, text))
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e
    await refreshKeyring(at.place)
    return act(await sealMessage(at.place, at.where, text))
  }
}
type SealedText = Awaited<ReturnType<typeof sealMessage>>

// Held ones being sealed again, and how often each was tried: a few times at most.
const resealing = new Set<string>()
const tries = new Map<string, number>()

async function reseal(s: Scheduled) {
  const at = placeOf(s)
  if (!at || s.text === null || resealing.has(s.id) || (tries.get(s.id) ?? 0) >= 3) return
  resealing.add(s.id)
  tries.set(s.id, (tries.get(s.id) ?? 0) + 1)
  try {
    // The key changed since this device last looked: fetch it first.
    await refreshKeyring(at.place)
    const text = s.text
    await withSealed(at, text, (sealed) => server.update(s.id, sealed))
  } catch {
    // Tried again at the next change or start.
  } finally {
    resealing.delete(s.id)
  }
}

// Only the newest load counts: a slower, older answer must not bring back
// what has gone since.
let newest = 0
let loading = 0

export async function reloadScheduled() {
  const mine = ++newest
  loading++
  try {
    const list = await Promise.all((await server.list()).map(opened))
    if (mine !== newest) return
    set(list)
  } catch {
    // Offline for a moment: keep what we have.
    return
  } finally {
    loading--
  }
  for (const s of items) if (s.held === 'key') void reseal(s)
}

/** While signed in: load now and whenever they change; say when one went late. */
export function followScheduled(): () => void {
  void reloadScheduled()
  const stop = onUserEvent((event, payload) => {
    if (event === 'joined' || event === 'scheduled_changed') void reloadScheduled()
    if (event === 'scheduled_sent' && (payload as { late?: boolean } | null)?.late)
      toast(t('scheduled.sentLate'))
  })
  return () => {
    stop()
    // One still on its way was for who signed out.
    newest++
    set([])
  }
}

/** A change made here: a list being loaded may be from before it, so it loads again. */
function changeHere(next: Scheduled[]) {
  set(next)
  if (loading > 0) void reloadScheduled()
}

/** Schedules `text` to go to `at` at `when`. */
export async function scheduleMessage(
  at: Scheduling,
  text: string,
  extras: ScheduledExtras,
  when: Date,
) {
  const where =
    at.place.kind === 'conversation'
      ? { conversation_id: at.where }
      : { channel_id: at.where, ...(at.thread ? { thread: at.thread } : {}) }
  const send_at = when.toISOString()
  const s = await makeOnce(['scheduled', where, text, extras, send_at], (client_id) =>
    withSealed(at, text, (sealed) =>
      server.create({ ...sealed, ...extras, ...where, send_at, client_id }),
    ),
  )
  const community_id = at.place.kind === 'community' ? at.place.id : null
  changeHere([...items.filter((i) => i.id !== s.id), { ...s, community_id, text }])
}

/** Puts a changed scheduled message in place of the old; where it goes does not change. */
const replace = (s: ScheduledWire, text: string | null) =>
  changeHere(items.map((i) => (i.id === s.id ? { ...s, community_id: i.community_id, text } : i)))

/** A new text for a scheduled message, with its mentions. */
export async function editScheduled(s: Scheduled, text: string, extras: ScheduledExtras) {
  const at = placeOf(s)
  // Said, not dropped: the words just typed stay in the box (ADR 0215).
  if (!at) throw new Error('no place to seal it for')
  const { reply_to: _reply, ...mentions } = extras
  const changed = await withSealed(at, text, (sealed) =>
    server.update(s.id, {
      ...sealed,
      mentions: mentions.mentions ?? [],
      mention: mentions.mention ?? null,
    }),
  )
  replace(changed, text)
}

/** A new time for a scheduled message. */
export async function moveScheduled(s: Scheduled, when: Date) {
  const change: ScheduledChange = { send_at: when.toISOString() }
  replace(await server.update(s.id, change), s.text)
}

export async function sendScheduled(s: Scheduled) {
  await server.sendNow(s.id)
  changeHere(items.filter((i) => i.id !== s.id))
}

export async function cancelScheduled(s: Scheduled) {
  await server.remove(s.id)
  changeHere(items.filter((i) => i.id !== s.id))
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The scheduled messages going to a channel (or one of its threads) or a conversation. */
export function useScheduled(where: string | undefined, thread?: string) {
  const all = useSyncExternalStore(subscribe, () => items)
  return useMemo(
    () =>
      where
        ? all.filter(
            (s) =>
              (s.channel_id ?? s.conversation_id) === where && (s.thread ?? undefined) === thread,
          )
        : [],
    [all, where, thread],
  )
}
