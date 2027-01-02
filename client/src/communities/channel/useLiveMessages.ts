// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react'
import type { Message } from '../../api/messages'
import { forgetFiles } from '../../attachments/files'
import type { CommunityLive } from '../../gateway/useCommunityLive'
import { noteTyping, stopTyping } from '../../typing/typingStore'
import { merge, withChanged, withoutAuthor, withoutGone, withPerson } from '../messageHistory'
import { applyPollEvent } from '../polls'
import { applyReaction } from '../reactions'
import { withoutThreadReply, withThreadReply } from '../threads'
import type { LoadedHistory } from './useHistory'
import type { ReadersPlace } from './useReadersPlace'

/** What happens here while it is open: new, changed and deleted messages, reactions, votes. */
export function useLiveMessages({
  subscribe,
  channelId,
  thread,
  currentUserId,
  loaded,
  place,
  openThreadRef,
  threadsChanged,
  rereadThread,
  pinsChanged,
}: {
  subscribe: CommunityLive['subscribe']
  channelId: string
  thread?: string
  currentUserId: string
  loaded: LoadedHistory
  place: ReadersPlace
  /** The thread open beside the channel now. */
  openThreadRef: { current: string | undefined }
  threadsChanged: () => void
  /** Asks for the state of one thread again. */
  rereadThread: (root: string) => void
  pinsChanged: () => void
}) {
  const { update, historyNowRef, arrivedDuringLoadRef, goneRef, setNewerArrived } = loaded
  const { liveIdsRef, incomingRef } = place
  useEffect(() => {
    // The files of deleted messages go with them (ADR 0193).
    const dropFiles = (isGone: (m: Message) => boolean) =>
      forgetFiles(
        (historyNowRef.current?.messages ?? [])
          .filter(isGone)
          .flatMap((m) => m.attachments ?? [])
          .map((f) => f.id),
      )
    return subscribe((event) => {
      if (event.type === 'typing' && event.channel_id === channelId && !thread)
        noteTyping(channelId, event.user_id, event.display_name)
      if (event.type === 'message_created' && event.message.channel_id === channelId) {
        const reply = event.message
        // A thread's reply (ADR 0040): the channel shows only its count; a
        // thread's panel only its own.
        if (reply.thread_id && reply.thread_id !== thread) {
          if (thread) return
          if (reply.author) stopTyping(channelId, reply.author.id)
          update((ms) =>
            ms.map((m) =>
              m.id === reply.thread_id
                ? withThreadReply(m, reply, currentUserId, openThreadRef.current)
                : m,
            ),
          )
          return threadsChanged()
        }
        if (thread && reply.thread_id !== thread) return
        if (thread)
          update((ms) =>
            ms.map((m) => (m.id === thread ? withThreadReply(m, reply, currentUserId, thread) : m)),
          )
        if (!thread && event.message.author) stopTyping(channelId, event.message.author.id)
        // An older part of the history is shown: a new message would leave a
        // gap. "Jump to present" says something new arrived.
        if (historyNowRef.current?.hasNewer) return setNewerArrived(true)
        arrivedDuringLoadRef.current?.set(event.message.id, event.message)
        liveIdsRef.current.add(event.message.id)
        update((ms) => merge(ms, [event.message]))
        if (event.message.author?.id !== currentUserId) incomingRef.current.push(event.message.id)
      }
      if (
        event.type === 'message_updated' &&
        event.message.channel_id === channelId &&
        !thread &&
        !event.message.thread_id
      ) {
        pinsChanged()
        // The list of threads names them by their first message (ADR 0215).
        const shown = historyNowRef.current?.messages.find((m) => m.id === event.message.id)
        if (shown?.thread) threadsChanged()
      }
      if (event.type === 'message_updated' && event.message.channel_id === channelId)
        update((ms) => withChanged(ms, event.message))
      if (event.type === 'person_changed') update((ms) => withPerson(ms, event))
      if (event.type === 'reaction_changed' && event.channel_id === channelId)
        update((ms) =>
          ms.map((m) =>
            m.id === event.message_id
              ? {
                  ...m,
                  reactions: applyReaction(m.reactions ?? [], {
                    emoji: event.emoji,
                    added: event.added,
                    mine: event.user_id === currentUserId,
                  }),
                }
              : m,
          ),
        )
      if (event.type === 'poll_changed' && event.channel_id === channelId)
        update((ms) => ms.map((m) => applyPollEvent(m, event, currentUserId)))
      if (event.type === 'message_deleted' && event.channel_id === channelId) {
        // A thread's reply went: one fewer in its count (ADR 0040).
        if (!thread && event.thread_id) {
          // Whether the one that went was unread, only the server knows.
          const root = historyNowRef.current?.messages.find((m) => m.id === event.thread_id)
          if (root?.thread?.unread && root.thread.replies > 1) rereadThread(event.thread_id)
          update((ms) => ms.map((m) => (m.id === event.thread_id ? withoutThreadReply(m) : m)))
          return threadsChanged()
        }
        if (thread && event.thread_id === thread)
          update((ms) => ms.map((m) => (m.id === thread ? withoutThreadReply(m) : m)))
        arrivedDuringLoadRef.current?.delete(event.id)
        goneRef.current.add(event.id)
        dropFiles((m) => m.id === event.id)
        update((ms) => withoutGone(ms, (m) => m.id === event.id))
        pinsChanged()
      }
      if (event.type === 'messages_deleted') {
        const gone = new Set(event.ids)
        gone.forEach((id) => arrivedDuringLoadRef.current?.delete(id))
        gone.forEach((id) => goneRef.current.add(id))
        dropFiles((m) => gone.has(m.id))
        update((ms) => withoutGone(ms, (m) => gone.has(m.id)))
        pinsChanged()
      }
      // A deleted account: its messages go, or stay as from "Deleted user".
      if (event.type === 'account_deleted') {
        if (event.messages_deleted) {
          goneRef.current.add(event.user_id)
          dropFiles((m) => m.author?.id === event.user_id)
        }
        update((ms) =>
          event.messages_deleted
            ? withoutGone(ms, (m) => m.author?.id === event.user_id)
            : withoutAuthor(ms, event.user_id),
        )
      }
    })
  }, [
    subscribe,
    channelId,
    currentUserId,
    thread,
    update,
    historyNowRef,
    arrivedDuringLoadRef,
    goneRef,
    setNewerArrived,
    liveIdsRef,
    incomingRef,
    openThreadRef,
    threadsChanged,
    rereadThread,
    pinsChanged,
  ])
}
