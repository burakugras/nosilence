// SPDX-License-Identifier: AGPL-3.0-only
/**
 * "I'm here" (ADR 0178): the user would talk, said in a community's lobby
 * before anyone sits in a room. Others see it in the presence; here is what
 * this app keeps meanwhile, in memory only: where the user said it, the cards
 * about it (someone else is here too, someone calls the user to their room),
 * and whom the user calls over once their own call is connected. It ends with
 * any call, by itself after a while (the server's clock), or taken back.
 */
import { useSyncExternalStore } from 'react'
import type { Channel } from '../api/communities'
import type { OnlineMember } from '../gateway/types'
import { onUserEvent } from '../gateway/userLive'
import { t } from '../i18n'
import { getNotificationSettings } from '../notifications/notifications'
import { showNotification } from '../platform'
import { myStatusChoice } from '../presence/myProfile'
import { navigate } from '../router'
import { isBlocked } from '../social/friendsStore'
import { play } from '../sounds/sounds'
import { channelOf, getCall, onCallChange } from './call'

type Place = { communityId: string; communityName: string }
export type MyReady = Place & { until?: string }

type Person = { id: string; display_name: string; avatar?: number | null }
export type ReadyCard = Place & {
  from: Person
  /** The room they call to; none: they are here too. */
  channel?: { id: string; name: string }
}

/** How long a card waits for an answer. */
export const CARD_MS = 2 * 60_000
/** After calling over, the button rests this long. */
export const CALLED_MS = 20_000

let mine: MyReady | null = null
let cards: ReadyCard[] = []
let calledIn: string | null = null
let callFrom: string | null = null
let resting: ReturnType<typeof setTimeout> | undefined
const timers = new Map<string, ReturnType<typeof setTimeout>>()

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useMyReady = () => useSyncExternalStore(subscribe, () => mine)
export const useReadyCards = () => useSyncExternalStore(subscribe, () => cards)
/** The community whose waiting people the user has just called over. */
export const useCalledIn = () => useSyncExternalStore(subscribe, () => calledIn)

/** Says it in one community; in another it ends. `ReadyKeeper` tells the server. */
export function beReady(place: Place) {
  if (mine?.communityId === place.communityId) return
  mine = place
  cards = cards.filter((c) => c.channel)
  changed()
}

export function noteUntil(communityId: string, until: string) {
  if (mine?.communityId !== communityId) return
  mine = { ...mine, until }
  changed()
}

export function endMyReady() {
  if (!mine) return
  mine = null
  // Who else is here mattered only while waiting too.
  cards = cards.filter((c) => c.channel)
  changed()
}

/** Those who are here and could be talked to, longest first. */
export const readyPeople = (people: Iterable<OnlineMember>, me: string) =>
  [...people]
    .filter((p) => p.ready_until && p.id !== me && !isBlocked(p.id))
    .sort((a, b) => a.ready_until!.localeCompare(b.ready_until!))

/** "Ayşe", "Ayşe and Cem", "Ayşe, Cem and 2 more". */
export function readyNames(people: { display_name: string }[]) {
  const [a, b] = people.map((p) => p.display_name)
  if (people.length < 2) return a ?? ''
  if (people.length === 2) return t('ready.twoNames', { name: a, name2: b })
  return t('communities.namesAndMore', { names: `${a}, ${b}`, count: people.length - 2 })
}

export type Room = { channel: Channel; people: number }

export const hasSeat = (r: Room) => r.people < (r.channel.capacity ?? Infinity)

/** Where to go together: an empty room first, else the calmest with a seat. */
export const roomFor = (rooms: Room[]): Room | undefined =>
  rooms.filter(hasSeat).sort((a, b) => a.people - b.people)[0]

const keyOf = (c: ReadyCard) => (c.channel ? 'call ' : 'here ') + c.communityId

export function dropCard(card: ReadyCard) {
  clearTimeout(timers.get(keyOf(card)))
  timers.delete(keyOf(card))
  const left = cards.filter((c) => keyOf(c) !== keyOf(card))
  if (left.length === cards.length) return
  cards = left
  changed()
}

const inFront = () => document.hasFocus() && !document.hidden

/** Shows the card, with a sound and, in the background, a notification. */
function announce(card: ReadyCard, title: string, body: string, open: () => void) {
  dropCard(card)
  // A call to a room says more than that its caller is here.
  if (card.channel) dropCard({ ...card, channel: undefined })
  // In the lobby itself the strip says who is here.
  const seen = !card.channel && inFront() && window.location.pathname === `/c/${card.communityId}`
  if (!seen) {
    cards = [...cards, card]
    timers.set(
      keyOf(card),
      setTimeout(() => dropCard(card), CARD_MS),
    )
    changed()
  }
  if (myStatusChoice() === 'dnd') return
  play(card.channel ? 'ring' : 'mention')
  if (!inFront() && getNotificationSettings().enabled) void showNotification(title, body, open)
}

/** Someone else is here too, while the user waits. */
export function announceHere(place: Place, from: Person) {
  announce(
    { ...place, from },
    t('ready.hereToo', { name: from.display_name }),
    place.communityName,
    () => navigate(`/c/${place.communityId}`),
  )
}

/** The people waiting changed: a card about someone who no longer does goes. */
export function reconcileHere(communityId: string, waiting: { id: string }[]) {
  const card = cards.find((c) => !c.channel && c.communityId === communityId)
  if (card && !waiting.some((p) => p.id === card.from.id)) dropCard(card)
}

type Invite = {
  community_id: string
  community_name: string
  channel_id: string
  channel_name: string
  from: Person
}

onUserEvent((event, payload) => {
  if (event === 'voice_invite') {
    const p = payload as Invite
    if (isBlocked(p.from.id) || channelOf(getCall())?.id === p.channel_id) return
    announce(
      {
        communityId: p.community_id,
        communityName: p.community_name,
        from: p.from,
        channel: { id: p.channel_id, name: p.channel_name },
      },
      t('ready.callsYou', { name: p.from.display_name }),
      `${p.channel_name} · ${p.community_name}`,
      () => navigate(`/c/${p.community_id}/${p.channel_id}`),
    )
  } else if (event === 'ready_ended') {
    const p = payload as { community_id: string; until: string }
    if (mine?.communityId === p.community_id && mine.until === p.until) endMyReady()
    // Answered on another device, or taken back: the call to a room is over.
    cards.filter((c) => c.communityId === p.community_id).forEach(dropCard)
  }
})

/** Once the user's call in `channelId` is connected, those who wait are called there. */
export function callOverFrom(channelId: string | null) {
  callFrom = channelId
}

/** The call in `channelId` is connected: whether to call the others now. */
export function takeCallOver(channelId: string) {
  const now = callFrom === channelId
  if (now) callFrom = null
  return now
}

/** The others were called: the button rests, so they are not called twice. */
export function noteCalled(communityId: string) {
  calledIn = communityId
  clearTimeout(resting)
  resting = setTimeout(() => {
    calledIn = null
    changed()
  }, CALLED_MS)
  changed()
}

onCallChange((call) => {
  if (channelOf(call)?.id !== callFrom) callFrom = null
  // Talking now, wherever it is.
  if (call) {
    endMyReady()
    cards.filter((c) => c.channel?.id === channelOf(call)?.id).forEach(dropCard)
  }
})

/** Signed out: nothing of it stays. */
export function forgetReady() {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  clearTimeout(resting)
  mine = calledIn = callFrom = null
  cards = []
  changed()
}
