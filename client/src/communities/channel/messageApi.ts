// SPDX-License-Identifier: AGPL-3.0-only
import {
  deleteMessage,
  editMessage,
  endPoll,
  listMessages,
  listPins,
  listPollVoters,
  listReactors,
  type listWithFiles,
  markRead,
  pinMessage,
  reactToMessage,
  sendMessage,
  votePoll,
} from '../../api/messages'
import type { Scheduling } from '../../scheduled/scheduledStore'

/**
 * Where the messages come from. A community text channel by default; a
 * conversation (direct or group, ADR 0015) passes its own.
 */
export type MessageApi = {
  list: typeof listMessages
  send: typeof sendMessage
  edit: typeof editMessage
  remove: typeof deleteMessage
  markRead: typeof markRead
  react: typeof reactToMessage
  reactors: typeof listReactors
  vote: typeof votePoll
  endPoll: typeof endPoll
  pollVoters: typeof listPollVoters
  pins: typeof listPins
  pin: typeof pinMessage
  /** Its messages with files, for the media gallery (ADR 0162). */
  files?: typeof listWithFiles
  /** Where its messages can be scheduled to (ADR 0121): sealed places only. */
  scheduling?: Scheduling
  /** A message's earlier versions, opened (ADR 0122), and who may see them. */
  history?: (messageId: string) => Promise<OpenedVersion[]>
  historyShownTo?: 'moderators' | 'author'
}

/** An earlier version of a message: its text (null when it cannot be opened here) and when. */
export type OpenedVersion = { text: string | null; written_at: string; replaced_at: string }

export const CHANNEL_API: MessageApi = {
  list: listMessages,
  send: sendMessage,
  edit: editMessage,
  remove: deleteMessage,
  markRead,
  react: reactToMessage,
  reactors: listReactors,
  vote: votePoll,
  endPoll,
  pollVoters: listPollVoters,
  pins: listPins,
  pin: pinMessage,
}
