// SPDX-License-Identifier: AGPL-3.0-only
import type { Channel, ChannelKind, SealedFilter } from '../api/communities'
import type { Message } from '../api/messages'
import type { PollEvent } from '../communities/polls'
import type { Game, Status } from '../presence/status'

/** Someone connected to the community right now. */
export type OnlineMember = {
  id: string
  display_name: string
  /** The voice channel they are in, if any. */
  voice_channel_id: string | null
  /** Sharing their screen in that channel (ADR 0026). */
  screen_sharing?: boolean
  /** Their microphone off, or the sound too, in that channel (ADR 0082). */
  muted?: boolean
  deafened?: boolean
  /** Muted after a while without a sign of them (ADR 0134). */
  away?: boolean
  /** Whose shared screen they watch, if any. */
  watching?: string | null
  /** Profile picture version (ADR 0017), or null. */
  avatar: number | null
  /** The pattern and colour they chose (ADR 0160). */
  look?: string | null
  /** "offline" for someone invisible who is in a voice channel. */
  status: Status
  status_text: string | null
  status_expires_at: string | null
  /** They said "I'm here" (ADR 0178): when it ends by itself. Not while in voice. */
  ready_until?: string | null
  /** The game they are playing (ADR 0117), if they show it. */
  game?: Game | null
}

export type LiveEvent =
  | { type: 'message_created'; message: Message }
  | { type: 'message_deleted'; id: string; channel_id: string; thread_id?: string | null }
  /** A ban deleted what someone wrote recently (ADR 0034). */
  | { type: 'messages_deleted'; ids: string[] }
  | { type: 'member_joined'; user_id: string; display_name: string }
  | { type: 'member_removed'; user_id: string }
  | { type: 'account_deleted'; user_id: string; messages_deleted: boolean }
  | { type: 'channel_created'; channel: Channel }
  | { type: 'channels_changed' }
  /** The community's own emoji changed (ADR 0038). */
  | { type: 'emoji_changed' }
  | { type: 'stickers_changed' }
  | { type: 'sounds_changed' }
  /** The word filter changed (ADR 0053): the new sealed list, or null. */
  | { type: 'word_filter_changed'; community_id: string; word_filter: SealedFilter | null }
  /** The community's scheduled events changed (ADR 0045). */
  | { type: 'events_changed' }
  | { type: 'community_updated'; community_id: string; name: string }
  | { type: 'member_updated'; user_id: string; role: string; timed_out_until?: string | null }
  /** Someone has a new name or picture (ADR 0215). */
  | { type: 'person_changed'; user_id: string; display_name: string; avatar: number | null }
  | { type: 'ownership_changed' }
  | { type: 'message_updated'; message: Message }
  | {
      type: 'reaction_changed'
      message_id: string
      channel_id: string
      emoji: string
      user_id: string
      added: boolean
    }
  /** Someone voted on a poll, or it ended early (ADR 0039). */
  | ({ type: 'poll_changed'; channel_id: string } & PollEvent)
  | { type: 'typing'; channel_id: string; user_id: string; display_name: string }
  /** The community's keys changed (ADR 0030): a new version, keys given, someone left. */
  | { type: 'key_changed'; version: number }
  | { type: 'key_rotation_needed' }
  | { type: 'keys_shared'; user_id: string }
  | { type: 'keys_needed'; user_id: string }

export type CommunityListener = {
  presence: (members: OnlineMember[]) => void
  event: (event: LiveEvent) => void
  /** Called on the first join and after every reconnect (missed events may need reloading). */
  joined: () => void
  /** The user was removed or the community was deleted. */
  removed: () => void
}

export type ReadyAnswer = {
  /** When it ends by itself, by the server's word. */
  said: (until: string) => void
  /** Not taken ("rate_limited", "forbidden", "over"…): it is not said. */
  refused: (reason: string) => void
}

export type CommunityConnection = {
  setVoiceChannel: (channelId: string | null) => void
  /** The user is typing in a text channel (ADR 0022). Fakes may leave it out. */
  typing?: (channelId: string) => void
  /** The user shares their screen in their voice channel (ADR 0026). */
  setScreenSharing?: (on: boolean) => void
  /** Whose shared screen the user watches, or null (ADR 0026). */
  setWatching?: (userId: string | null) => void
  /** The user's microphone off, or the sound too, in their voice channel (ADR 0082). */
  setVoiceState?: (state: { muted: boolean; deafened: boolean; away: boolean }) => void
  /** Says "I'm here" (ADR 0178), and again after every reconnect until it ends. */
  sayReady?: (answer: ReadyAnswer) => void
  /** Ends the one that would end at `until`, also one another device said. */
  endReady?: (until?: string) => void
  /** Invites those who said it to the user's voice channel. */
  callReady?: () => void
  close: () => void
}

/** Opens the live connection for one community. Swappable in tests. */
export type ConnectCommunity = (
  communityId: string,
  listener: CommunityListener,
) => CommunityConnection

export type VoiceTopicHandlers = {
  /** Reply to every successful (re)join. */
  joined: (reply: { action: 'create' | 'wait'; group_id: string }) => void
  event: (event: string, payload: Record<string, unknown>) => void
  /** Not allowed (not a member, or not a voice channel). */
  refused: () => void
  /** The server ended the topic. */
  closed: () => void
}

export type VoiceTopic = {
  /** Resolves true when the server accepted the message. */
  push: (event: string, payload: object) => Promise<boolean>
  close: () => void
}

/** Opens a call's MLS topic (`voice:<channel>` or `call:<conversation>`). Swappable in tests. */
export type OpenVoiceTopic = (
  topic: string,
  params: () => object,
  handlers: VoiceTopicHandlers,
) => VoiceTopic

/** A message someone else wrote in one of the user's communities (ADR 0014). */
export type MessageNotice = {
  message_id: string
  /** Its number, for whether a count has it already (ADR 0175). */
  seq?: number
  community_id: string
  community_name: string
  channel_id: string
  channel_name: string
  channel_kind?: ChannelKind
  /** A thread's reply (ADR 0040): the thread it is in. */
  thread_id?: string | null
  /** Null for a webhook's post. */
  author_id?: string | null
  author_name: string
  /** Plain text, or the ciphertext the app opens (ADR 0030). */
  text?: string
  ciphertext?: string
  key_version?: number
  /** The user was named, or everyone/here was (ADR 0017). */
  mentioned?: boolean
}
