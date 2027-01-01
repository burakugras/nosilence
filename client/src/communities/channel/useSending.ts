// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/http'
import type { GroupDraft, Message, PollDraft } from '../../api/messages'
import { upload, uploadPrepared, type AttachmentMeta } from '../../attachments/files'
import { notAllowed } from '../../automod/match'
import { formatWait, useCountdown, withoutWait } from '../../components/useCountdown'
import { noteSent, type FavoriteGif } from '../../gifs/favorites'
import type { LinkDraft, LinkPreview } from '../../links/preview'
import type { Prepared } from '../../scheduled/ScheduledBar'
import { scheduleMessage } from '../../scheduled/scheduledStore'
import { toast } from '../../ui/toasts'
import { messageError } from '../../validation'
import type { Recording } from '../../voiceMessages/recorder'
import { useCustomEmojiView } from '../customEmojiContext'
import { toWire } from '../customEmojiText'
import type { useDraft } from '../drafts'
import { mentionsIn, type Mentionable } from '../mentions'
import { onTheWay } from '../onTheWay'
import type { Sticker } from '../stickers'
import { whenAhead } from '../when'
import { filterText } from './filterText'
import type { MessageApi } from './messageApi'
import type { useLinkDraft } from './useLinkDraft'

type Written = {
  text: string
  files: File[]
  replyTo: Message | null
  gif?: FavoriteGif
  voice?: Recording
  sticker?: Sticker
}

/** Whether nothing was changed since: the words, the files, what it answers. */
const sameWritten = (a: Written, b: Written) =>
  a.text === b.text &&
  a.files.length === b.files.length &&
  a.files.every((f, i) => f === b.files[i]) &&
  a.replyTo?.id === b.replyTo?.id &&
  a.gif === b.gif &&
  a.voice === b.voice &&
  a.sticker === b.sticker

/**
 * What could not be sent from each place, and its number: sent again as it
 * was, it is the same message, though the first may have arrived (ADR 0196),
 * also after having looked elsewhere meanwhile.
 */
const failed = new Map<string, { what: Written; id: string }>()

/** Everything that leaves the composer: messages, files, GIFs, polls, scheduled messages. */
export function useSending({
  api,
  channelId,
  draft: { key, text, setText, replyTo, setReplyTo, files, setFiles, setVoice },
  link: linkCard,
  people,
  canMentionEveryone,
  wordFilter,
  slowMode,
  setMessage,
  showSent,
  onSent,
}: {
  api: MessageApi
  channelId: string
  draft: ReturnType<typeof useDraft>
  link: ReturnType<typeof useLinkDraft>
  people: Mentionable[]
  canMentionEveryone: boolean
  wordFilter?: (text: string) => string | null
  /** Seconds to wait after each message (slow mode, ADR 0053); 0: no wait. */
  slowMode: number
  setMessage: (problem: string | undefined) => void
  /** Puts the user's own message in the list and goes to it. */
  showSent: (m: Message, slideIn?: boolean) => Promise<void>
  /** A message from the box is on its way: "typing" starts anew. */
  onSent: () => void
}) {
  const { t } = useTranslation()
  const customEmoji = useCustomEmojiView()
  const [uploading, setUploading] = useState<string>()
  const [sending, setSending] = useState(false)
  // Sending too fast: a live countdown; sending stays off until it ends.
  const wait = useCountdown()
  // Slow mode (ADR 0053): the wait after each message, shown calmly under
  // the box rather than as an error.
  const pace = useCountdown()
  const waiting = wait.secondsLeft > 0 || pace.secondsLeft > 0
  const [waitReason, setWaitReason] = useState<string>()

  // Messages go one after another, in the order they were sent: a second
  // Enter while the first is on its way waits for it.
  const sendQueue = useRef<Promise<void>>(Promise.resolve())

  function send(event?: FormEvent) {
    event?.preventDefault()
    if (waiting) return
    // With files, the text may be empty.
    const error = files.length > 0 && !text.trim() ? undefined : messageError(text)
    if (error) return setMessage(error)
    const listed = wordFilter?.(text)
    if (listed) return setMessage(notAllowed(listed))
    const what = {
      text,
      files,
      replyTo,
      card: linkCard.cardFor(text),
    }
    sendQueue.current = onTheWay(sendQueue.current.then(() => sendOne(what)))
  }

  // Whether the user is still here to see what went wrong.
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  async function sendOne(what: {
    text: string
    files: File[]
    replyTo: typeof replyTo
    card?: LinkDraft
    /** A favorite GIF, sent on its own as a new encrypted file (ADR 0042). */
    gif?: FavoriteGif
    /** A recorded voice message (ADR 0046), sent on its own. */
    voice?: Recording
    /** A community sticker (ADR 0065), sent on its own: only its id. */
    sticker?: Sticker
  }) {
    // The last error stays until the send succeeds: clearing it first made it
    // vanish and come back on every try, and the page jumped.
    setSending(true)
    const before = failed.get(key)
    const id = before && sameWritten(before.what, what) ? before.id : crypto.randomUUID()
    try {
      // Each file: prepared, encrypted and uploaded, then sent with the message.
      const attachments: AttachmentMeta[] = []
      if (what.voice) {
        setUploading(t('communities.uploading'))
        const { blob, type, duration, peaks } = what.voice
        const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'
        attachments.push(
          await uploadPrepared({ blob, name: `Voice message.${ext}`, type, duration, peaks }),
        )
      }
      if (what.gif) {
        const { blob, name, width, height, id } = what.gif
        setUploading(t('communities.uploading'))
        const sentGif = await uploadPrepared({
          blob,
          name,
          type: 'image/gif',
          ...(width ? { width, height } : {}),
        })
        void noteSent(id, sentGif.id)
        attachments.push(sentGif)
      }
      for (const [i, f] of what.files.entries()) {
        setUploading(
          what.files.length > 1
            ? t('communities.uploading2', { value: i + 1, length: what.files.length })
            : t('communities.uploading'),
        )
        attachments.push(await upload(f))
      }
      setUploading(undefined)
      const link = what.card && (await sentCard(what.card))
      const sentMessage = await api.send(channelId, toWire(what.text.trim(), customEmoji.list), {
        id,
        ...mentionsIn(what.text, people, canMentionEveryone),
        reply_to: what.replyTo?.id ?? null,
        ...(attachments.length ? { attachments } : {}),
        ...(link ? { link } : {}),
        ...(what.sticker ? { sticker: what.sticker.id } : {}),
      })
      failed.delete(key)
      // Your own message always brings you to the end.
      await showSent(sentMessage, true)
      onSent()
      // Only what was sent goes: anything typed since stays in the box.
      setText((t) => (t === what.text ? '' : t))
      setFiles((f) => (f === what.files ? [] : f))
      setReplyTo((r) => (r === what.replyTo ? null : r))
      if (!what.gif && !what.voice && !what.sticker) linkCard.forgetTakenOff()
      setMessage(undefined)
      if (slowMode > 0) pace.start(slowMode)
    } catch (e) {
      failed.set(key, { what, id })
      setUploading(undefined)
      // What was said is not lost: it is back to listen to, and to send again.
      if (what.voice) setVoice((now) => now ?? what.voice)
      if (!here.current)
        toast(e instanceof ApiError ? e.message : t('communities.couldNotSendTheMessage'), 'error')
      if (e instanceof ApiError && e.code === 'slow_mode' && e.retryAfter) {
        // The server's count (another device, a reload): the same calm wait,
        // which replaces any earlier problem.
        pace.start(e.retryAfter)
        setMessage(undefined)
        return
      }
      if (e instanceof ApiError && e.retryAfter) {
        // Keep the text; show a countdown instead of an error that goes stale.
        wait.start(e.retryAfter)
        setWaitReason(e.reason ?? withoutWait(e.message))
        return
      }
      setMessage(
        e instanceof ApiError
          ? (e.field('text') ?? e.message)
          : t('communities.couldNotSendTheMessage'),
      )
    } finally {
      setSending(false)
    }
  }

  /** A text checked as sending checks it, ready to seal for later (ADR 0121). */
  function prepareScheduled(draft: string): Prepared {
    const error = messageError(draft)
    if (error) return { problem: error }
    const listed = wordFilter?.(draft)
    if (listed) return { problem: notAllowed(listed) }
    return {
      text: toWire(draft.trim(), customEmoji.list),
      extras: mentionsIn(draft, people, canMentionEveryone),
    }
  }

  /** Sends what is written at `when` instead of now: text and its reply only. */
  async function scheduleDraft(when: Date) {
    const at = api.scheduling
    if (!at) return
    const ready = prepareScheduled(text)
    if ('problem' in ready) return setMessage(ready.problem)
    const what = { text, replyTo }
    try {
      await scheduleMessage(
        at,
        ready.text,
        { ...ready.extras, reply_to: replyTo?.id ?? null },
        when,
      )
      setText((now) => (now === what.text ? '' : now))
      setReplyTo((r) => (r === what.replyTo ? null : r))
      linkCard.forgetTakenOff()
      setMessage(undefined)
      toast(t('scheduled.scheduledFor', { when: whenAhead(when.toISOString()) }))
    } catch (e) {
      setMessage(
        e instanceof ApiError ? (e.field('text') ?? e.message) : t('scheduled.couldNotSchedule'),
      )
    }
  }

  // These go at once, alone; what is being written stays.
  function sendAlone(what: { voice: Recording } | { gif: FavoriteGif } | { sticker: Sticker }) {
    if (waiting) return
    const all = { text: '', files: [], replyTo, ...what }
    sendQueue.current = onTheWay(sendQueue.current.then(() => sendOne(all)))
  }

  /** A card as it goes: its picture encrypted and stored; without it if that fails. */
  async function sentCard({ picture, ...card }: LinkDraft): Promise<LinkPreview> {
    if (!picture) return card
    try {
      return { ...card, image: await uploadPrepared(picture) }
    } catch {
      return card
    }
  }

  /** Before a poll or a group post: the wait, and the words the community does not allow. */
  function checkPost(words: string, choices: string[]) {
    if (pace.secondsLeft > 0)
      throw new Error(t('communities.slowModeYouCanSend', { value: formatWait(pace.secondsLeft) }))
    const listed = wordFilter?.(filterText({ text: words, poll: { choices } }))
    if (listed) throw new Error(notAllowed(listed))
  }

  async function afterPost(sentMessage: Message) {
    await showSent(sentMessage)
    if (slowMode > 0) pace.start(slowMode)
  }

  /** Sends a group post (ADR 0118): the game is the message's text, the note is sealed with it. */
  async function sendGroup(game: string, group: GroupDraft) {
    checkPost(game, [group.note])
    await afterPost(await api.send(channelId, game, { poll: group }))
  }

  /** Sends a poll: the question is the message's text, the options are sealed with it. */
  async function sendPoll(question: string, poll: PollDraft) {
    checkPost(question, poll.options)
    await afterPost(
      await api.send(channelId, toWire(question, customEmoji.list), {
        ...mentionsIn(question, people, canMentionEveryone),
        poll,
      }),
    )
  }

  return {
    send,
    sendAlone,
    sendGroup,
    sendPoll,
    prepareScheduled,
    scheduleDraft,
    sending,
    uploading,
    /** Sending is off for now: too fast, or slow mode. */
    waiting,
    tooFast: wait.secondsLeft > 0,
    /** Why, while sending too fast. */
    waitText:
      wait.secondsLeft > 0
        ? t('communities.youCanSendAgainIn', { waitReason, value: formatWait(wait.secondsLeft) })
        : undefined,
    paceLeft: pace.secondsLeft,
  }
}
