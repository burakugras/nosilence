// SPDX-License-Identifier: AGPL-3.0-only
import { Presence, Socket } from 'phoenix'
import { fetchSocketTicket } from '../api/messages'
import { ApiError } from '../api/http'
import { socketUrl } from '../platform'
import { statusOf, type PresenceMeta } from '../presence/status'
import { rememberAvatars } from '../ui/avatars'
import { forgetConnection, noteSocket } from './connection'
import type { ConnectCommunity, OnlineMember, OpenVoiceTopic, ReadyAnswer } from './types'

// Retry quickly at first so a short network drop recovers within the 3 s target.
const RECONNECT_MS = [100, 500, 1000, 2000]

let socket: Socket | undefined
let ticket = ''
let users = 0

let session: { userId: string; ended: () => void } | undefined

/**
 * Called when the server says this session of `userId` is over: ended on
 * another device, or run out; or another tab signed someone else in, whose
 * cookie this one would then use (ADR 0193).
 */
export function onSessionEnd(userId: string, ended: () => void): () => void {
  const mine = { userId, ended }
  session = mine
  return () => {
    if (session === mine) session = undefined
  }
}

function endSession() {
  socket?.disconnect()
  session?.ended()
}

/**
 * Refreshes the 60-second ticket. A reconnect attempt that races this uses the
 * old ticket, fails, and the next attempt carries the fresh one.
 */
async function refreshTicket() {
  try {
    const given = await fetchSocketTicket()
    // A server older than this app does not say whose it is (ADR 0194).
    if (session && given.user_id && given.user_id !== session.userId) return endSession()
    ticket = given.token
  } catch (error) {
    // Signed out: stop trying instead of retrying forever.
    if (error instanceof ApiError && error.status === 401) endSession()
  }
}

/**
 * Phoenix looks into the session storage as it starts (for its long polling,
 * not used here); a browser that refuses it would leave no connection at all.
 */
function sessionStore(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    return window.sessionStorage
  } catch {
    return { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  }
}

async function acquireSocket(): Promise<Socket> {
  users += 1
  if (socket) return socket
  const options = {
    authToken: () => ticket,
    // Phoenix takes it, its types do not name it.
    sessionStorage: sessionStore(),
    reconnectAfterMs: (tries: number) => RECONNECT_MS[tries - 1] ?? 3000,
    rejoinAfterMs: (tries: number) => RECONNECT_MS[tries - 1] ?? 3000,
  }
  const s = new Socket(socketUrl, options)
  socket = s
  s.onError(() => void refreshTicket())
  // Shown as "Reconnecting…" (ADR 0101); not when this socket was let go.
  s.onOpen(() => noteSocket(true))
  s.onError(() => socket === s && noteSocket(false))
  s.onClose(() => socket === s && noteSocket(false))
  await refreshTicket()
  s.connect()
  return s
}

function releaseSocket() {
  users -= 1
  if (users === 0 && socket) {
    const s = socket
    socket = undefined
    s.disconnect()
    forgetConnection()
  }
}

// Idle (ADR 0017): reported on every community topic and the user's own topic.
let idle = false
const communityChannels = new Set<ReturnType<Socket['channel']>>()

/** No input for a while (`presence/idle.ts`), or back again. */
export function setIdle(value: boolean) {
  if (value === idle) return
  idle = value
  communityChannels.forEach((ch) => ch.push('activity', { idle }))
}

/** One presence entry per person, from all their connections. */
export function toOnlineMember(id: string, metas: PresenceMeta[]): OnlineMember {
  const first = metas[0] ?? {}
  return {
    id,
    display_name: String(first.display_name ?? ''),
    // Several tabs or devices: any one of them in voice counts.
    voice_channel_id: metas.map((m) => m.voice_channel_id).find(Boolean) ?? null,
    screen_sharing: metas.some((m) => m.screen_sharing === true),
    watching: metas.map((m) => m.watching).find(Boolean) ?? null,
    // The desktop app plays; another tab of theirs does not clear it.
    game: metas.map((m) => m.game).find(Boolean) ?? null,
    // From the connection in the call.
    muted: metas.find((m) => m.voice_channel_id)?.muted === true,
    deafened: metas.find((m) => m.voice_channel_id)?.deafened === true,
    away: metas.find((m) => m.voice_channel_id)?.away === true,
    // In voice on another device: they are talking already.
    ready_until: metas.some((m) => m.voice_channel_id)
      ? null
      : (metas.map((m) => m.ready_until).find(Boolean) ?? null),
    avatar: first.avatar ?? null,
    look: first.look,
    status: statusOf(metas),
    status_text: first.status_text ?? null,
    status_expires_at: first.status_expires_at ?? null,
  }
}

/** Joined now; while it is not, joining again says what is to be said. The types leave `state` out. */
const isJoined = (ch: ReturnType<Socket['channel']>) =>
  (ch as unknown as { state: string }).state === 'joined'

/**
 * "Is typing" goes out once every few seconds, so one said before the topic is
 * there (a page just opened) is kept for a moment and said when it is.
 */
const TYPING_KEPT_MS = 3000
function lateTyping() {
  let kept: { id: string; at: number } | undefined
  return {
    keep: (id: string) => void (kept = { id, at: Date.now() }),
    take() {
      const id = kept && Date.now() - kept.at < TYPING_KEPT_MS ? kept.id : undefined
      kept = undefined
      return id
    },
  }
}

/** One shared WebSocket; one channel per open community page. */
export const connectCommunity: ConnectCommunity = (communityId, listener) => {
  let closed = false
  let voiceChannelId: string | null = null
  let screenSharing = false
  let watching: string | null = null
  let voiceState = { muted: false, deafened: false, away: false }
  const pushVoiceState = () => {
    if (voiceState.muted || voiceState.deafened || voiceState.away)
      channel?.push('voice_state', voiceState)
  }
  let channel: ReturnType<Socket['channel']> | undefined
  const early = lateTyping()
  // "I'm here" (ADR 0178), while the user means it.
  let ready: { until?: string; answer: ReadyAnswer } | undefined
  const pushReady = () => {
    const mine = ready
    if (!mine || !channel || !isJoined(channel)) return
    channel
      .push('ready', { on: true, until: mine.until ?? null })
      .receive('ok', ({ until }: { until: string }) => {
        // Taken back before the answer came.
        if (ready !== mine) return channel?.push('ready', { on: false, until })
        mine.until = until
        mine.answer.said(until)
      })
      .receive('error', ({ reason }: { reason?: string }) => {
        if (ready !== mine) return
        ready = undefined
        mine.answer.refused(reason ?? '')
      })
  }

  void acquireSocket().then((s) => {
    if (closed) return releaseSocket()
    const ch = s.channel(`community:${communityId}`)
    channel = ch
    const presence = new Presence(ch)
    presence.onSync(() => {
      const members = presence.list<OnlineMember>((id, { metas }) =>
        toOnlineMember(id, metas as PresenceMeta[]),
      )
      rememberAvatars(members)
      listener.presence(members)
    })
    ch.on('message_created', (message) => listener.event({ type: 'message_created', message }))
    ch.on('message_deleted', (p) => listener.event({ type: 'message_deleted', ...p }))
    ch.on('messages_deleted', (p) => listener.event({ type: 'messages_deleted', ...p }))
    ch.on('member_joined', (p) => listener.event({ type: 'member_joined', ...p }))
    ch.on('member_removed', (p) => listener.event({ type: 'member_removed', ...p }))
    ch.on('account_deleted', (p) => listener.event({ type: 'account_deleted', ...p }))
    ch.on('channel_created', (channel) => listener.event({ type: 'channel_created', channel }))
    ch.on('channels_changed', () => listener.event({ type: 'channels_changed' }))
    ch.on('emoji_changed', () => listener.event({ type: 'emoji_changed' }))
    ch.on('stickers_changed', () => listener.event({ type: 'stickers_changed' }))
    ch.on('sounds_changed', () => listener.event({ type: 'sounds_changed' }))
    ch.on('word_filter_changed', (p) => listener.event({ type: 'word_filter_changed', ...p }))
    ch.on('events_changed', () => listener.event({ type: 'events_changed' }))
    ch.on('community_updated', (p) => listener.event({ type: 'community_updated', ...p }))
    ch.on('member_updated', (p) => listener.event({ type: 'member_updated', ...p }))
    ch.on('person_changed', (p) => listener.event({ type: 'person_changed', ...p }))
    ch.on('ownership_changed', () => listener.event({ type: 'ownership_changed' }))
    ch.on('message_updated', (message) => listener.event({ type: 'message_updated', message }))
    ch.on('reaction_changed', (p) => listener.event({ type: 'reaction_changed', ...p }))
    ch.on('poll_changed', (p) => listener.event({ type: 'poll_changed', ...p }))
    ch.on('typing', (p) => listener.event({ type: 'typing', ...p }))
    ch.on('key_changed', (p) => listener.event({ type: 'key_changed', ...p }))
    ch.on('key_rotation_needed', () => listener.event({ type: 'key_rotation_needed' }))
    ch.on('keys_shared', (p) => listener.event({ type: 'keys_shared', ...p }))
    ch.on('keys_needed', (p) => listener.event({ type: 'keys_needed', ...p }))
    ch.on('removed', () => listener.removed())
    communityChannels.add(ch)
    ch.join()
      .receive('ok', () => {
        // After a reconnect the server has forgotten our voice channel and idle; tell it again.
        if (voiceChannelId) ch.push('voice_join', { channel_id: voiceChannelId })
        if (voiceChannelId && screenSharing) ch.push('screen_share', { on: true })
        if (voiceChannelId && watching) ch.push('screen_watch', { user_id: watching })
        if (voiceChannelId) pushVoiceState()
        if (idle) ch.push('activity', { idle })
        pushReady()
        const typingIn = early.take()
        if (typingIn) ch.push('typing', { channel_id: typingIn })
        listener.joined()
      })
      // Anything else is the server's own trouble: Phoenix joins again by itself.
      .receive('error', (answer) => saidNo(answer) && listener.removed())
  })

  return {
    setVoiceChannel(channelId) {
      voiceChannelId = channelId
      channel?.push(channelId ? 'voice_join' : 'voice_leave', { channel_id: channelId })
      // Joining resets it on the server: say it again.
      if (channelId) pushVoiceState()
    },
    typing(channelId) {
      if (channel) channel.push('typing', { channel_id: channelId })
      else early.keep(channelId)
    },
    setScreenSharing(on) {
      screenSharing = on
      if (voiceChannelId) channel?.push('screen_share', { on })
    },
    setWatching(id) {
      watching = id
      if (voiceChannelId) channel?.push('screen_watch', { user_id: id })
    },
    setVoiceState(state) {
      voiceState = state
      if (voiceChannelId) channel?.push('voice_state', state)
    },
    sayReady(answer) {
      ready = { answer }
      // Not joined yet: joining says it.
      pushReady()
    },
    endReady(until) {
      ready = undefined
      if (until && channel && isJoined(channel)) channel.push('ready', { on: false, until })
    },
    callReady() {
      channel?.push('ready_call', {})
    },
    close() {
      if (closed) return
      closed = true
      if (channel) {
        communityChannels.delete(channel)
        channel.leave()
        releaseSocket()
      }
    },
  }
}

/** Events on the user's own topic (ADR 0014, ADR 0015, ADR 0017, ADR 0031). */
const USER_EVENTS = [
  'notify',
  'friends_changed',
  'saved_changed',
  // On another of the user's apps (ADR 0195): something was read; the account's
  // own settings changed.
  'channel_read',
  'thread_read',
  'thread_followed',
  'conversation_read',
  'account_changed',
  // Places pinned to the sidebar (ADR 0161), here or elsewhere.
  'sidebar_pins_changed',
  // Reminders (ADR 0120): set or taken off elsewhere; one is due.
  'reminders_changed',
  'reminder_due',
  // Scheduled messages (ADR 0121): changed elsewhere or held; one went.
  'scheduled_changed',
  'scheduled_sent',
  'event_started',
  'events_changed',
  'friend_requested',
  // What is shown of others and of places, on whichever page (ADR 0215): a
  // person's name or picture, channels of any community, offers of ownership,
  // and, for moderators, what a community's settings list.
  'person_changed',
  'places_changed',
  'offers_changed',
  'moderation_changed',
  'conversation_changed',
  'dm_created',
  'dm_updated',
  'dm_deleted',
  'dm_reaction_changed',
  'dm_poll_changed',
  'profile_changed',
  'notification_settings_changed',
  'friends_presence',
  'friend_presence',
  // Friends' voice channels (ADR 0047).
  'friends_activity',
  'friend_activity',
  // The inbox (ADR 0049).
  'inbox_new',
  'inbox_seen',
  'inbox_changed',
  'identity_changed',
  'pairing',
  'verify',
  'verifications_changed',
  'dm_typing',
  'community_renamed',
  // Removed from one, or it was deleted, whichever page is open (ADR 0192).
  'community_left',
  // Messages deleted in any of the user's communities (ADR 0193).
  'messages_gone',
  // One edited there; someone the user knew deleted their account (ADR 0215).
  'message_changed',
  'account_deleted',
  'community_restyled',
  // Reports to moderators (ADR 0053): how many wait; a report was reviewed.
  'reports_changed',
  'report_reviewed',
  // Sound effects turned on or off in a community (ADR 0052).
  'sound_effects_changed',
  // A conversation's keys (ADR 0031).
  'conversation_key_changed',
  'conversation_key_rotation_needed',
  'conversation_keys_shared',
  'conversation_keys_needed',
  // A request to turn two-step verification off waits, or went (ADR 0062).
  'two_factor_recovery',
  // Calls in conversations (ADR 0110).
  'calls',
  'call_state',
  'call_ring',
  'call_ring_end',
  // "I'm here" (ADR 0178): called to someone's room; one's own ended.
  'voice_invite',
  'ready_ended',
] as const
export type UserEventName = (typeof USER_EVENTS)[number] | 'joined'

/**
 * The user's own topic: friends, conversations and their messages, and
 * messages in their communities for desktop notifications. `joined` is
 * reported on every (re)join, so views can reload what they may have missed.
 * Returns a function that stops listening.
 */
let userChannel: ReturnType<Socket['channel']> | undefined

// The game being played (ADR 0117), shown to friends and fellow members
// through the user's own topic; sent again on every (re)join.
let playing: string | null = null

/** The game being played now, or null; only once the user chose to show it. */
export function setPlaying(game: string | null) {
  if (game === playing) return
  playing = game
  userChannel?.push('playing', { game })
}

/** The user is typing in a conversation (ADR 0022). */
export function sendConversationTyping(conversationId: string) {
  if (userChannel) userChannel.push('typing', { conversation_id: conversationId })
  else earlyConversation.keep(conversationId)
}
const earlyConversation = lateTyping()

export function openUserTopic(
  userId: string,
  onEvent: (event: UserEventName, payload: unknown) => void,
) {
  let closed = false
  let channel: ReturnType<Socket['channel']> | undefined
  void acquireSocket().then((s) => {
    if (closed) return releaseSocket()
    const ch = s.channel(`user:${userId}`)
    channel = ch
    for (const name of USER_EVENTS) ch.on(name, (payload) => onEvent(name, payload))
    communityChannels.add(ch)
    userChannel = ch
    ch.join().receive('ok', () => {
      if (idle) ch.push('activity', { idle })
      if (playing) ch.push('playing', { game: playing })
      const typingIn = earlyConversation.take()
      if (typingIn) ch.push('typing', { conversation_id: typingIn })
      onEvent('joined', null)
    })
  })
  return () => {
    if (closed) return
    closed = true
    if (channel) {
      if (userChannel === channel) userChannel = undefined
      communityChannels.delete(channel)
      channel.leave()
      releaseSocket()
    }
  }
}

/** The server let nobody in on purpose, and did not only fail (ADR 0185). */
const saidNo = (answer?: { reason?: string }) => answer?.reason === 'not_found'

/**
 * The MLS topic of one call: a voice channel's, or a conversation's (ADR
 * 0110). `params` is called on every (re)join, so each join carries a fresh
 * key package.
 */
export const openVoiceTopic: OpenVoiceTopic = (topic, params, handlers) => {
  let closed = false
  let channel: ReturnType<Socket['channel']> | undefined

  void acquireSocket().then((s) => {
    if (closed) return releaseSocket()
    const ch = s.channel(topic, params)
    channel = ch
    for (const event of [
      'create',
      'welcome',
      'commit',
      'commit_request',
      'reset',
      'superseded',
      'removed',
    ])
      ch.on(event, (payload) => handlers.event(event, payload))
    // The server ends the topic after reset/superseded/removed; never rejoin by ourselves then.
    ch.onClose(() => handlers.closed())
    ch.join()
      .receive('ok', (reply) => handlers.joined(reply))
      .receive('error', (answer) => saidNo(answer) && handlers.refused())
  })

  return {
    push: (event, payload) =>
      new Promise((resolve) => {
        if (!channel) return resolve(false)
        channel
          .push(event, payload)
          .receive('ok', () => resolve(true))
          .receive('error', () => resolve(false))
          .receive('timeout', () => resolve(false))
      }),
    close() {
      if (closed) return
      closed = true
      if (channel) {
        channel.leave()
        releaseSocket()
      }
    },
  }
}
