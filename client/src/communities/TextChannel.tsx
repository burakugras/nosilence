// SPDX-License-Identifier: AGPL-3.0-only
import { CallLine } from '../social/CallLine'
import { useTranslation } from 'react-i18next'
import { t as translate } from '../i18n'
import { toast } from '../ui/toasts'
import { Skeleton } from '../ui/Skeleton'
import { SavedMark } from '../saved/SavedMark'
import { EmptyState } from '../ui/EmptyState'
import { mayShowTyping } from '../typing/typingSetting'
import { noteTyping, stopTyping, typingSignal, typingText, useTyping } from '../typing/typingStore'
import { useBlocked } from '../social/friendsStore'
import { flushSync } from 'react-dom'
import { keepTabStop, onMessageKey, setTabStop } from './messageKeys'
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  memo,
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { ApiError } from '../api/http'
import {
  deleteMessage,
  editMessage,
  listMessages,
  listReactors,
  endPoll,
  listPollVoters,
  votePoll,
  markRead,
  reactToMessage,
  sendMessage,
  type Message,
  type GroupDraft,
  type PollDraft,
  type PollVotes,
  type MessagePage,
  type Reaction,
  listPins,
  listWithFiles,
  pinMessage,
  type Reactors,
  type ReplyPreview,
} from '../api/messages'
import { FormMessage } from '../components/Field'
import { formatWait, useCountdown, withoutWait } from '../components/useCountdown'
import { paceLabel } from '../automod/slowMode'
import { notAllowed } from '../automod/match'
import type { CommunityLive } from '../gateway/useCommunityLive'
import {
  LIVE_SLACK,
  MAX_LOADED,
  merge,
  reconcile,
  withNewer,
  withOlder,
  withoutOldest,
  withReactions,
  type History,
} from './messageHistory'
import { MAX_MESSAGE, messageError } from '../validation'
import { Avatar } from '../ui/Avatar'
import { EmojiPicker } from '../ui/EmojiPicker'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { navigate } from '../router'
import { Attachments } from '../attachments/Attachments'
import {
  fileProblem,
  MAX_FILES,
  isVoice,
  upload,
  uploadPrepared,
  type AttachmentMeta,
} from '../attachments/files'
import { PendingFiles } from './PendingFiles'
import { CommunityContext } from './communityContext'
import { openCommunitySettings } from '../settings/settingsDialog'
import { PinnedBar, PinnedMark, PinsPanel } from './PinsPanel'
import { dayLabel, dayOf, when, whenAhead } from './when'
import { mentionsIn, suggestions, typingMention, type Mentionable } from './mentions'
import { MessageText } from './MessageText'
import { WebhookCard, WebhookTag } from './WebhookPost'
import type { CardPerson } from '../social/PersonCard'
import { formatShortcut, plainText } from './format'
import { applyReaction, reactorsText } from './reactions'
import { quickReactions, rememberReaction } from './recentReactions'
import { customReactionId, toTyped, toWire } from './customEmojiText'
import { useCustomEmojiView } from './customEmojiContext'
import { emojiSuggestions, typingEmoji, type EmojiSuggestion } from './emojiSuggest'
import { CustomEmojiImage } from '../ui/CustomEmojiImage'
import { useEmojiGroups } from '../ui/emojiList'
import { useSkinTone } from '../ui/skinTone'
import { GroupDialog } from './GroupDialog'
import { GroupView, type GroupPerson } from './GroupView'
import { PollDialog } from './PollDialog'
import { PollView } from './PollView'
import { useStickerView } from './stickerContext'
import type { Sticker } from './stickers'
import { applyPollEvent, noVotes, withMyChoice } from './polls'
import { formatTime } from '../ui/dates'
import { draftKey, useDraft } from './drafts'
import { ThreadsPanel } from './ThreadsPanel'
import { LinkCard } from '../links/LinkCard'
import { GifPicker } from '../gifs/GifPicker'
import { StickerImage } from '../ui/StickerImage'
import type { Recording } from '../voiceMessages/recorder'
import { VoiceRecorder } from '../voiceMessages/VoiceRecorder'
import { ForwardDialog } from '../forward/ForwardDialog'
import { ForwardedFrom, ForwardedMark } from '../forward/ForwardedFrom'
import { originOf, type MessageSource } from '../forward/origin'
import { isSaved, toggleSaved, useSavedVersion } from '../saved/savedStore'
import { ReminderChoices } from '../reminders/ReminderChoices'
import { EditHistoryPopover } from './EditHistory'
import { ScheduledBar, type Prepared } from '../scheduled/ScheduledBar'
import { scheduleMessage, useScheduled, type Scheduling } from '../scheduled/scheduledStore'
import { ReminderMark } from '../reminders/ReminderMark'
import { changeReminder, reminderAt, useRemindersVersion } from '../reminders/remindersStore'
import { noteSent, type FavoriteGif } from '../gifs/favorites'
import {
  firstLink,
  makePreview,
  usePreviewsOn,
  type LinkDraft,
  type LinkPreview,
} from '../links/preview'
import { keep, recall } from '../data/memoryCache'
import { agoText, repliesText, unreadThreads, withoutThreadReply, withThreadReply } from './threads'
import { confirmAction } from '../ui/confirm'
import { useConnectionBack } from '../gateway/connection'
import { StreamSlot } from '../voice/StreamSlot'
import { measureComposer } from '../layout/composerRoom'
import { createPortal } from 'react-dom'
import { SheetBackdrop } from '../ui/SheetBackdrop'
import { useLongPress } from '../ui/longPress'
import { isTouch, usePhone } from '../ui/phone'
import { ToolSheet } from '../ui/ToolSheet'
import { MediaButton } from '../media/MediaButton'
import { setMediaPlace } from '../media/mediaStore'

/** Wait this long after typing stops before making a link's preview. */
const PREVIEW_AFTER_MS = 700

/** Messages by the same person within this time are shown as one group. */
const GROUP_MS = 5 * 60 * 1000

/** Unread messages already on screen when the channel opens stay tinted this long. */
const OPENING_TINT_MS = 3000
/** Once every new message has been seen, the "New" line stays this much longer. */
const NEW_LINE_LINGER_MS = 5000
/** Wait this long after reading before saving the position (fewer requests). */
const SAVE_READ_MS = 800
/** The latest messages a channel keeps in memory for the next visit (ADR 0080). */
const KEPT_MESSAGES = 50
type KeptMessages = { messages: Message[]; hasMore: boolean; readSeq: number }

const item = (el: HTMLElement, id: string) =>
  el.querySelector<HTMLElement>(`[data-message-id="${id}"]`)

/** True if any part of the message is inside the visible part of the list. */
function inSight(el: HTMLElement, id: string) {
  const li = item(el, id)
  if (!li) return false
  const top = li.offsetTop - el.offsetTop
  return top < el.scrollTop + el.clientHeight && top + li.offsetHeight > el.scrollTop
}

/**
 * Where the messages come from. A community text channel by default; a
 * conversation (direct or group, ADR 0015) passes its own.
 */

/** How long a message pointed at stays lit (matches `reply-flash` in index.css). */
const FLASH_MS = 2600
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

const CHANNEL_API: MessageApi = {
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

type Props = {
  channel: { id: string; name: string }
  api?: MessageApi
  /** The heading and the composer's label; "#<channel name>" by default. */
  title?: string
  /** The composer's label when it differs from the title ("#general"). */
  /** The composer's label and placeholder; "Message #general" by default. */
  composerLabel?: string
  /** Shown under the heading (for example "not end-to-end encrypted"). */
  notice?: ReactNode
  /** The top of the history (ADR 0074), once nothing older is left to load. */
  intro?: ReactNode
  /** In front of the title in the header (an icon). */
  icon?: ReactNode
  /** Next to the title, smaller (the other person's @username). */
  subtitle?: string
  /** Buttons at the start and end of the header (menu, members). */
  headerStart?: ReactNode
  /** What stays in a phone's header, where the rest is behind "More" (ADR 0164). */
  headerAction?: ReactNode
  headerEnd?: ReactNode
  currentUserId: string
  /** Owners may delete anyone's messages. */
  canDeleteAny: boolean
  live: Pick<CommunityLive, 'generation' | 'subscribe'>
  /** How many messages here the user has not seen yet (for the channel list). */
  onUnreadChange?: (count: number) => void
  /** Who can be mentioned with @username here (ADR 0017). */
  people?: Mentionable[]
  /** Opens a person's card (ADR 0069), from an author's name or picture or a mention. */
  onOpenPerson?: (person: CardPerson, anchor: HTMLElement) => void
  /** Moderators and owners may mention @everyone and @here. */
  canMentionEveryone?: boolean
  /** Writing is not possible here: why, shown instead of the composer. */
  closed?: ReactNode
  /**
   * Only moderators write here (an announcement channel, ADR 0131): shown
   * instead of the composer. Unlike `closed`, people still vote and join.
   */
  readOnly?: ReactNode
  /** Tells the others the user is typing (ADR 0022); throttled here. */
  onTyping?: () => void
  /** May pin and unpin messages (ADR 0023). */
  canPin?: boolean
  /** A message to scroll to once loaded (a search result, ADR 0025). */
  focusId?: string | null
  /** This is a thread's panel (ADR 0040): the id of the message it hangs from. */
  thread?: string
  /** The message a thread hangs from, as it changes (a thread's panel). */
  onRoot?: (root: Message) => void
  /** A community channel's threads (ADR 0040). */
  threads?: ThreadsControl
  /** The reader started or stopped following a thread (in its panel). */
  followChange?: { id: string; following: boolean }
  /** Where the messages are: they can be saved and forwarded (ADR 0043). */
  source?: MessageSource
  /** A community's messages can be reported to its moderators (ADR 0053). */
  onReport?: (m: Message) => void
  /** Seconds to wait after each message (slow mode, ADR 0053); 0 or none: no wait. */
  slowMode?: number
  /** The community's word filter (ADR 0053): the listed entry a text has, or null. */
  wordFilter?: (text: string) => string | null
}

/** A message's words as the word filter reads them: its text, and a poll's options. */
const filterText = (m: { text: string; poll?: { choices?: string[] } | null }) =>
  [m.text, ...(m.poll?.choices ?? [])].join('\n')

/** What a channel needs for its threads (ADR 0040). */
export type ThreadsControl = {
  /** The thread open next to the channel, if any. */
  openId?: string
  onOpen: (root: Message) => void
  list: () => Promise<Message[]>
}

export function TextChannel({
  channel,
  api = CHANNEL_API,
  title = `#${channel.name}`,
  composerLabel,
  notice,
  intro,
  icon,
  subtitle,
  headerStart,
  headerAction,
  headerEnd,
  currentUserId,
  canDeleteAny,
  live,
  onUnreadChange,
  people = [],
  canMentionEveryone = false,
  closed: closedBy,
  readOnly,
  onTyping,
  canPin = false,
  focusId,
  thread,
  onRoot,
  threads,
  followChange,
  source,
  onReport,
  onOpenPerson,
  slowMode = 0,
  wordFilter,
}: Props) {
  // Whatever keeps the composer away; only `closedBy` stops votes and joins too.
  const closed = closedBy ?? readOnly
  const { t } = useTranslation()
  // Saved messages (ADR 0043): marks follow the user's other devices.
  useSavedVersion()
  useRemindersVersion()
  const savedKind = source?.kind
  const [forwarding, setForwarding] = useState<Message | null>(null)
  // A channel seen before shows its last messages at once while the latest
  // page loads (ADR 0080); not when it opens to show one message. A thread
  // keeps its own (ADR 0114): sharing the channel's showed the channel's
  // messages above the thread, and the thread's in the channel.
  const keptKey = thread ? `messages:${channel.id}:thread:${thread}` : `messages:${channel.id}`
  const [kept] = useState(() => (focusId ? undefined : recall<KeptMessages>(keptKey)))
  const [history, setHistory] = useState<History | undefined>(
    kept && { messages: kept.messages, hasMore: kept.hasMore },
  )
  const fromKept = useRef(kept !== undefined)
  // Something new arrived while an older part of the history was shown.
  const [newerArrived, setNewerArrived] = useState(false)
  // What is being written stays here when the user goes elsewhere (ADR 0158).
  const { text, setText, replyTo, setReplyTo, files, setFiles } = useDraft(
    draftKey(channel.id, thread),
  )
  // The @word (ADR 0017) or :word (ADR 0038) being typed, and the highlighted suggestion.
  const [typing, setTyping] = useState<{
    kind: 'mention' | 'emoji'
    start: number
    query: string
    index: number
  } | null>(null)
  // The community's own emoji (ADR 0038); none in conversations.
  const customEmoji = useCustomEmojiView()
  // Stickers only where they belong: a community's channels (ADR 0065).
  const stickers = useStickerView()
  const canSticker = source?.kind === 'channel'
  // Who can add stickers gets a way there from the empty tab (ADR 0104).
  const view = useContext(CommunityContext)
  const addStickers = view?.canModerate
    ? () => {
        setGifsAt(null)
        openCommunitySettings(view.community.id, 'stickers')
      }
    : undefined
  const emojiGroups = useEmojiGroups(typing?.kind === 'emoji')
  const tone = useSkinTone()
  // Making a poll (ADR 0039), or a group post (ADR 0118): in channels and
  // group chats, not in a direct conversation.
  const [makingPoll, setMakingPoll] = useState(false)
  const [makingGroup, setMakingGroup] = useState(false)
  const canGroup = source?.kind === 'channel' || (source?.kind === 'conversation' && source.group)
  // Recording a voice message in the composer's place (ADR 0046).
  const [recording, setRecording] = useState(false)
  // The composer's GIF picker (ADR 0042), next to its button.
  const [gifsAt, setGifsAt] = useState<HTMLElement | null>(null)
  // The emoji picker of the composer, and where the caret was when it opened.
  const [emojiFor, setEmojiFor] = useState<{
    anchor: HTMLElement
    start: number
    end: number
  } | null>(null)
  // Others typing here, and the user's own signal (ADR 0022).
  const typers = useTyping(thread ? `${channel.id}#${thread}` : channel.id).filter(
    (p) => p.id !== currentUserId,
  )
  const typingNow = typingText(typers.map((p) => p.name))
  const [signal] = useState(() => typingSignal(mayShowTyping))
  const composer = useRef<HTMLTextAreaElement>(null)
  // Back to a draft: the cursor goes on from its end, not its start.
  useLayoutEffect(() => {
    const box = composer.current
    box?.setSelectionRange(box.value.length, box.value.length)
  }, [])
  // The messages as they are now, for jumping to an original further back.
  const historyNow = useRef(history)
  // The newest `markAllRead`, for the document's key listener.
  const markAllReadRef = useRef(() => {})
  // Set as the list is drawn, so a live event right after sees what is shown.
  useLayoutEffect(() => {
    historyNow.current = history
    markAllReadRef.current = markAllRead
  })
  // Live messages that arrived while the latest page was on its way: the page
  // may have been read before they were stored, so they are added to it.
  const arrivedDuringLoad = useRef<Map<string, Message> | null>(null)
  // Where the reaction picker is open: the message and the button it hangs on.
  const [picking, setPicking] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  // "Remind me" open on a message (ADR 0120).
  const [reminding, setReminding] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  // The send button's menu: schedule the message (ADR 0121).
  const [schedulingFrom, setSchedulingFrom] = useState<HTMLElement | null>(null)
  // A message's edit history, open (ADR 0122).
  const [historyOf, setHistoryOf] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const scheduledHere = useScheduled(api.scheduling?.where, api.scheduling?.thread)
  // The card of the first link being written (ADR 0041), and links whose card
  // the writer took off.
  const [linkDraft, setLinkDraft] = useState<{ url: string; card: LinkDraft | null | 'loading' }>()
  const [noPreview, setNoPreview] = useState<string[]>([])
  const previews = usePreviewsOn()
  const linkNow = previews && !closed ? firstLink(text) : undefined
  const wanted = linkNow && !noPreview.includes(linkNow) ? linkNow : undefined
  useEffect(() => {
    if (wanted === linkDraft?.url) return
    const timer = window.setTimeout(() => {
      if (!wanted) return setLinkDraft(undefined)
      setLinkDraft({ url: wanted, card: 'loading' })
      void makePreview(wanted).then((card) =>
        setLinkDraft((d) => (d?.url === wanted ? { url: wanted, card } : d)),
      )
    }, PREVIEW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [wanted, linkDraft?.url])
  const [uploading, setUploading] = useState<string>()
  const phone = usePhone()
  /** The message whose actions are open as a sheet. */
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  function addFiles(list: FileList | File[]) {
    const added = [...list]
    const problem = added.map(fileProblem).find(Boolean)
    if (problem) return setMessage(problem)
    if (files.length + added.length > MAX_FILES)
      return setMessage(t('communities.aMessageCanCarryAt', { MAXFILES: MAX_FILES }))
    setMessage(undefined)
    setFiles((f) => [...f, ...added])
  }
  // The pinned messages (ADR 0023): the bar and the panel; `pinsVersion` reloads them.
  const [pins, setPins] = useState<Message[] | 'error'>()
  const [pinsAnchor, setPinsAnchor] = useState<HTMLElement | null>(null)
  const [pinsVersion, setPinsVersion] = useState(0)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState<string>()
  const { generation, subscribe } = live
  // Back online after a drop the socket did not notice (ADR 0102): the
  // latest page is asked for again, as after a reconnect.
  const [backOnline, setBackOnline] = useState(0)
  const messages = history?.messages
  // Threads (ADR 0040): the channel's list of them, reloaded a moment after
  // something changes, and how many followed ones have unread replies.
  const [threadList, setThreadList] = useState<Message[] | 'error'>()
  const [threadsUnread, setThreadsUnread] = useState(0)
  const [threadsVersion, setThreadsVersion] = useState(0)
  const [threadsAnchor, setThreadsAnchor] = useState<HTMLElement | null>(null)
  const openThreadId = threads?.openId
  const openThread = useRef(openThreadId)
  useEffect(() => {
    openThread.current = openThreadId
  })
  const listThreads = useRef(threads?.list)
  useEffect(() => {
    listThreads.current = threads?.list
  })
  const hasThreads = !!threads
  useEffect(() => {
    if (!hasThreads || threadsVersion === 0) return
    let active = true
    const timer = window.setTimeout(() => {
      listThreads
        .current?.()
        .then((ts) => {
          if (!active) return
          setThreadList(ts)
          setThreadsUnread(unreadThreads(ts))
        })
        .catch(() => active && setThreadList('error'))
    }, 1500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [hasThreads, threadsVersion])
  // A thread opened here is being read: its replies are not unread.
  useEffect(() => {
    if (!openThreadId) return
    setHistory(
      (h) =>
        h && {
          ...h,
          messages: h.messages.map((m) =>
            m.id === openThreadId && m.thread?.unread
              ? { ...m, thread: { ...m.thread, unread: 0 } }
              : m,
          ),
        },
    )
    setThreadsVersion((v) => v + 1)
  }, [openThreadId])
  const followed = followChange
  useEffect(() => {
    if (!followed) return
    setHistory(
      (h) =>
        h && {
          ...h,
          messages: h.messages.map((m) =>
            m.id === followed.id && m.thread
              ? { ...m, thread: { ...m.thread, following: followed.following } }
              : m,
          ),
        },
    )
    setThreadsVersion((v) => v + 1)
  }, [followed])
  // A thread's panel tells what its first message is now.
  const root = thread ? messages?.find((m) => m.id === thread) : undefined
  useEffect(() => {
    if (root) onRoot?.(root)
  }, [root, onRoot])

  // The answered message was deleted, perhaps while the user was elsewhere:
  // the server would refuse the answer (ADR 0158).
  useEffect(() => {
    if (!replyTo || replyTo.id === thread || !history || history.hasNewer) return
    const first = history.messages[0]
    if (!first || replyTo.inserted_at < first.inserted_at) return
    const now = history.messages.find((m) => m.id === replyTo.id)
    if (!now || now.deleted) setReplyTo(null)
  }, [history, replyTo, thread, setReplyTo])
  const update = (change: (messages: Message[]) => Message[]) =>
    setHistory((h) => h && { ...h, messages: change(h.messages) })

  // Scrolling (Burak's choice): other people's messages never move the view.
  // New ones out of sight are announced by a strip that leads to the first of
  // them. The view moves only for the reader's own actions: opening the channel
  // and sending go to the end; loading older messages keeps the place.
  const list = useRef<HTMLOListElement>(null)
  // Opening the reply bar shortens the list: a reader at the end stays there.
  const keepAtEnd = useRef(false)
  useLayoutEffect(() => {
    const el = list.current
    if (keepAtEnd.current && el) el.scrollTop = el.scrollHeight
    keepAtEnd.current = false
  }, [replyTo])
  // The list gets shorter for other reasons too (a watched stream opening
  // above, ADR 0026): a reader who was at the end stays at the end.
  const hasList = !!history?.messages.length
  useEffect(() => {
    const el = list.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let height = el.clientHeight
    const observer = new ResizeObserver(() => {
      const before = height
      height = el.clientHeight
      if (height < before && el.scrollHeight - el.scrollTop - before < 8)
        el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasList])
  const scrollToEnd = useRef(false)
  // Counts the user's sends: the live copy of their own message often arrives
  // before the reply, so the last message may not change when the reply comes.
  const [sent, setSent] = useState(0)
  // Set by the first load: where the user had stopped reading (ADR 0010).
  const opening = useRef<{ readSeq: number | undefined } | null>(
    kept ? { readSeq: kept.readSeq } : null,
  )
  // More unread messages above the loaded page ("50+").
  const [moreUnreadAbove, setMoreUnreadAbove] = useState(false)
  // The read position last saved to the server.
  const savedSeq = useRef(kept?.readSeq ?? -1)
  // Messages from others waiting to be checked: did they land in sight?
  const incoming = useRef<string[]>([])
  // A message that stays in place while messages come or go around it
  // (loading older or newer ones, the far end let go; ADR 0061): its
  // distance from the top of the view.
  const anchor = useRef<{ id: string; top: number } | null>(null)
  function holdPlace(id: string | undefined) {
    const el = list.current
    const li = el && id ? item(el, id) : null
    anchor.current = el && li && id ? { id, top: li.offsetTop - el.scrollTop } : null
  }
  // Messages from others that arrived out of sight and have not been on screen
  // yet (tinted until they are), and the first of them (marked with a "New"
  // line; the strip takes the reader there).
  const [unseenIds, setUnseenIds] = useState<string[]>([])
  // Messages that came while the channel was open: they slide in (ADR 0068).
  const liveIds = useRef(new Set<string>())
  const [firstUnseenId, setFirstUnseenId] = useState<string>()
  // Sending too fast: a live countdown; sending stays off until it ends.
  const wait = useCountdown()
  // Slow mode (ADR 0053): the wait after each message, shown calmly under
  // the box rather than as an error.
  const pace = useCountdown()
  const waiting = wait.secondsLeft > 0 || pace.secondsLeft > 0
  // Messages the word filter hid that the reader chose to see.
  const [shownAnyway, setShownAnyway] = useState<ReadonlySet<string>>(new Set())
  const hidden = (m: Message) =>
    !!wordFilter &&
    !m.deleted &&
    m.author?.id !== currentUserId &&
    !shownAnyway.has(m.id) &&
    !!wordFilter(filterText(m))
  // The user's own message being edited, if any.
  const [editingId, setEditingId] = useState<string>()
  const [waitReason, setWaitReason] = useState<string>()
  const firstId = messages?.[0]?.id
  const lastId = messages?.[messages.length - 1]?.id

  /**
   * Messages that have now been on screen are no longer unseen. Each one
   * counts only once it was actually visible; the "New" line stays where it is.
   */
  const markSeen = useCallback(() => {
    const el = list.current
    if (!el) return
    setUnseenIds((ids) => {
      const left = ids.filter((id) => !inSight(el, id))
      return left.length === ids.length ? ids : left
    })
  }, [])

  // Scrolling the list from code (when the channel opens) also fires scroll
  // events; until this time they are not the reader's and change nothing.
  const quietUntil = useRef(0)
  function onScroll() {
    if (performance.now() >= quietUntil.current) markSeen()
  }

  // When everything new has been seen, the "New" line goes after a while.
  // How many unseen messages are out of sight: the "new messages" button is
  // only for those (ADR 0101). The ones on screen at opening stay tinted for
  // a moment but need no button.
  const [unseenOut, setUnseenOut] = useState(0)
  // Measured right after the list is drawn, before the button would show.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const count = () => setUnseenOut(unseenIds.filter((id) => !inSight(el, id)).length)
    count()
    el.addEventListener('scroll', count, { passive: true })
    return () => el.removeEventListener('scroll', count)
  }, [unseenIds, messages])

  const allSeen = unseenIds.length === 0
  useEffect(() => {
    if (!allSeen || !firstUnseenId) return
    const timer = window.setTimeout(() => setFirstUnseenId(undefined), NEW_LINE_LINGER_MS)
    return () => window.clearTimeout(timer)
  }, [allSeen, firstUnseenId])

  // "50+" only while something is still unseen.
  const moreAbove = moreUnreadAbove && unseenIds.length > 0

  /** Scrolls so the first message the reader has not seen is at the top. */
  function jumpToFirstUnseen() {
    const el = list.current
    const first = el && firstUnseenId ? item(el, firstUnseenId) : null
    if (el && first) el.scrollTop = first.offsetTop - el.offsetTop
    markSeen()
  }

  // Opening the channel: start at the first message after where the user
  // stopped reading; everything from there on counts as new.
  const hasMore = Boolean(history?.hasMore)
  useLayoutEffect(() => {
    const el = list.current
    if (!el || !opening.current || !messages) return
    {
      const readSeq = opening.current.readSeq
      opening.current = null
      // A thread's first message is its subject, already read in the channel
      // (ADR 0076): only its replies can be new.
      const unread = messages.filter(
        (m) =>
          (readSeq === undefined || m.seq > readSeq) &&
          m.author?.id !== currentUserId &&
          m.id !== thread,
      )
      if (unread.length === 0) {
        el.scrollTop = el.scrollHeight
        return
      }
      const first = item(el, unread[0].id)
      el.scrollTop = first ? first.offsetTop - el.offsetTop : el.scrollHeight
      // Again once the "New" line is drawn: it is taller, and near the end it
      // would push the last unread messages out of sight.
      scrollToUnseen.current = true
      setUnseenIds(unread.map((m) => m.id))
      setFirstUnseenId(unread[0].id)
      setMoreUnreadAbove(hasMore && (readSeq === undefined || readSeq < messages[0].seq))
      // Those already on screen fade to normal after a moment, not at once.
      quietUntil.current = performance.now() + OPENING_TINT_MS
      window.setTimeout(markSeen, OPENING_TINT_MS)
    }
  }, [messages, hasMore, currentUserId, markSeen, thread])

  // A thread opened next to its channel takes the cursor, to answer at once
  // (ADR 0076); not when it opened to show one of its messages.
  useEffect(() => {
    if (thread && !focusId && !isTouch()) requestAnimationFrame(() => composer.current?.focus())
    // Once, as the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const scrollToUnseen = useRef(false)
  useLayoutEffect(() => {
    const el = list.current
    if (!el || !scrollToUnseen.current || !firstUnseenId) return
    scrollToUnseen.current = false
    const first = item(el, firstUnseenId)
    if (first) el.scrollTop = first.offsetTop - el.offsetTop
  }, [firstUnseenId])

  const noneUnseen = unseenIds.length === 0
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const arrived = incoming.current
    incoming.current = []
    if (scrollToEnd.current) {
      // The reader sent a message: they are up to date.
      scrollToEnd.current = false
      el.scrollTop = el.scrollHeight
      setUnseenIds([])
      setFirstUnseenId(undefined)
      return
    }
    // Only messages that landed out of sight count as unseen (and all of them
    // while the page is in the background).
    const outOfSight = arrived.filter((id) => item(el, id) && (document.hidden || !inSight(el, id)))
    if (outOfSight.length > 0) {
      // A new batch after everything was seen moves the "New" line to it.
      if (noneUnseen) setFirstUnseenId(outOfSight[0])
      setUnseenIds((ids) => [...ids, ...outOfSight])
    }
  }, [lastId, noneUnseen, sent])

  useLayoutEffect(() => {
    const held = anchor.current
    const el = list.current
    if (!held || !el) return
    anchor.current = null
    const li = item(el, held.id)
    if (li) el.scrollTop = li.offsetTop - held.top
  }, [firstId, lastId])

  // At the present, a long stay in a busy channel lets the oldest messages go
  // (they load again with "Load older messages"); the view stays put.
  const atPresent = !history?.hasNewer
  useLayoutEffect(() => {
    if (!history || !atPresent) return
    const all = history.messages
    if (all.length <= MAX_LOADED + LIVE_SLACK) return
    // Only messages above the view go; the first one on screen holds the place.
    const el = list.current
    const first = el ? all.findIndex((m) => inSight(el, m.id)) : -1
    const fewer = withoutOldest(history, first < 0 ? all.length : first)
    if (!fewer) return
    holdPlace(fewer.messages[0].id)
    setHistory(fewer)
  }, [history, atPresent])

  // Messages no longer loaded (let go at the far end, or deleted) are not unseen.
  useEffect(() => {
    if (!messages) return
    const loadedIds = new Set(messages.map((m) => m.id))
    setUnseenIds((ids) => {
      const left = ids.filter((id) => loadedIds.has(id))
      return left.length === ids.length ? ids : left
    })
  }, [messages])

  // Latest page on open and after every reconnect.
  useEffect(() => {
    let active = true
    const arrived = new Map<string, Message>()
    arrivedDuringLoad.current = arrived
    api
      .list(channel.id)
      .then((page) => {
        if (!active) return
        if (arrivedDuringLoad.current === arrived) arrivedDuringLoad.current = null
        const inPage = new Set(page.messages.map((m) => m.id))
        const missing = [...arrived.values()].filter((m) => !inPage.has(m.id))
        // Shown from memory: what others wrote since then is new (ADR 0080).
        if (fromKept.current && kept) {
          fromKept.current = false
          const since = Math.max(kept.messages.at(-1)?.seq ?? -1, savedSeq.current)
          const fresh = page.messages.filter(
            (m) => m.seq > since && m.author?.id !== currentUserId && m.id !== thread,
          )
          if (fresh.length > 0) {
            setUnseenIds((ids) => [...ids, ...fresh.map((m) => m.id)])
            setFirstUnseenId((id) => id ?? fresh[0].id)
          }
        }
        setHistory((current) => {
          // An older part of the history is shown: "Jump to present" brings the latest.
          if (current?.hasNewer) return current
          // Only the first load sets the starting point; reconnects keep the view.
          if (!current) {
            opening.current = { readSeq: page.read?.seq }
            savedSeq.current = page.read?.seq ?? -1
          }
          if (page.threads_unread !== undefined) setThreadsUnread(page.threads_unread)
          const next = reconcile(current, page)
          return missing.length > 0 ? { ...next, messages: merge(missing, next.messages) } : next
        })
      })
      // The module's t: a language change must not load the channel again.
      .catch(() => active && setMessage(translate('communities.couldNotLoadMessages')))
    return () => {
      active = false
    }
  }, [api, channel.id, generation, backOnline, kept, currentUserId, thread])

  // The latest messages as they are now, for the next visit (ADR 0080). The
  // read position is the one saved when the channel closes.
  useEffect(() => {
    if (!history || history.hasNewer) return
    const tail = history.messages.slice(-KEPT_MESSAGES)
    keep<KeptMessages>(keptKey, {
      messages: tail,
      hasMore: history.hasMore || history.messages.length > tail.length,
      readSeq: savedSeq.current,
    })
  }, [history, keptKey])
  useEffect(
    () => () => {
      const last = recall<KeptMessages>(keptKey)
      if (last) keep<KeptMessages>(keptKey, { ...last, readSeq: savedSeq.current })
    },
    [keptKey],
  )

  useEffect(() => {
    let active = true
    api
      .pins(channel.id)
      .then((ms) => active && setPins(ms))
      .catch(() => active && setPins('error'))
    return () => {
      active = false
    }
  }, [api, channel.id, generation, backOnline, pinsVersion])

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'typing' && event.channel_id === channel.id && !thread)
          noteTyping(channel.id, event.user_id, event.display_name)
        if (event.type === 'message_created' && event.message.channel_id === channel.id) {
          const reply = event.message
          // A thread's reply (ADR 0040): the channel shows only its count; a
          // thread's panel only its own.
          if (reply.thread_id && reply.thread_id !== thread) {
            if (thread) return
            if (reply.author) stopTyping(channel.id, reply.author.id)
            update((ms) =>
              ms.map((m) =>
                m.id === reply.thread_id
                  ? withThreadReply(m, reply, currentUserId, openThread.current)
                  : m,
              ),
            )
            return setThreadsVersion((v) => v + 1)
          }
          if (thread && reply.thread_id !== thread) return
          if (thread)
            update((ms) =>
              ms.map((m) =>
                m.id === thread ? withThreadReply(m, reply, currentUserId, thread) : m,
              ),
            )
          if (!thread && event.message.author) stopTyping(channel.id, event.message.author.id)
          // An older part of the history is shown: a new message would leave a
          // gap. "Jump to present" says something new arrived.
          if (historyNow.current?.hasNewer) return setNewerArrived(true)
          arrivedDuringLoad.current?.set(event.message.id, event.message)
          liveIds.current.add(event.message.id)
          update((ms) => merge(ms, [event.message]))
          if (event.message.author?.id !== currentUserId) incoming.current.push(event.message.id)
        }
        if (
          event.type === 'message_updated' &&
          event.message.channel_id === channel.id &&
          !thread &&
          !event.message.thread_id
        )
          setPinsVersion((v) => v + 1)
        if (event.type === 'message_updated' && event.message.channel_id === channel.id)
          update((ms) =>
            ms.map((m) => (m.id === event.message.id ? withReactions(event.message, m) : m)),
          )
        if (event.type === 'reaction_changed' && event.channel_id === channel.id)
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
        if (event.type === 'poll_changed' && event.channel_id === channel.id)
          update((ms) => ms.map((m) => applyPollEvent(m, event, currentUserId)))
        if (event.type === 'message_deleted' && event.channel_id === channel.id) {
          // A thread's reply went: one fewer in its count (ADR 0040).
          if (!thread && event.thread_id) {
            update((ms) => ms.map((m) => (m.id === event.thread_id ? withoutThreadReply(m) : m)))
            return setThreadsVersion((v) => v + 1)
          }
          if (thread && event.thread_id === thread)
            update((ms) => ms.map((m) => (m.id === thread ? withoutThreadReply(m) : m)))
          arrivedDuringLoad.current?.delete(event.id)
          update((ms) => ms.filter((m) => m.id !== event.id))
          setPinsVersion((v) => v + 1)
        }
        if (event.type === 'messages_deleted') {
          const gone = new Set(event.ids)
          gone.forEach((id) => arrivedDuringLoad.current?.delete(id))
          update((ms) => ms.filter((m) => !gone.has(m.id)))
          setPinsVersion((v) => v + 1)
        }
        // A deleted account: its messages go, or stay as from "Deleted user".
        if (event.type === 'account_deleted')
          update((ms) =>
            event.messages_deleted
              ? ms.filter((m) => m.author?.id !== event.user_id)
              : ms.map((m) => (m.author?.id === event.user_id ? { ...m, author: null } : m)),
          )
      }),
    [subscribe, channel.id, currentUserId, thread],
  )

  // Save the read position: the newest message before the first one the reader
  // has not had on screen yet. Messages visible right now count as read even
  // while their tint still shows. Saved a moment after it was reached, and at
  // once when the channel is left or the page is hidden or closed.
  const pendingRead = useRef<Message>(undefined)
  const flushRead = useCallback(() => {
    const target = pendingRead.current
    pendingRead.current = undefined
    if (!target || target.seq <= savedSeq.current) return
    savedSeq.current = target.seq
    api.markRead(channel.id, target.id).catch(() => undefined)
  }, [api, channel.id])

  useEffect(() => {
    const el = list.current
    if (!messages?.length || opening.current) return
    const unseen = new Set(unseenIds)
    let target: Message | undefined
    for (const m of messages) {
      if (unseen.has(m.id) && !(el && !document.hidden && inSight(el, m.id))) break
      target = m
    }
    if (!target || target.seq <= savedSeq.current) return
    pendingRead.current = target
    const timer = window.setTimeout(flushRead, SAVE_READ_MS)
    return () => window.clearTimeout(timer)
  }, [messages, unseenIds, flushRead])

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) flushRead()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushRead)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushRead)
      // Leaving the channel (or the page): save what was read.
      flushRead()
    }
  }, [flushRead])

  // The channel list shows how many are still unread here.
  const unreadCount = unseenIds.length
  useEffect(() => {
    onUnreadChange?.(unreadCount)
  }, [unreadCount, onUnreadChange])

  // Coming back to a hidden tab: what is on screen now has been seen.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) window.setTimeout(markSeen, OPENING_TINT_MS)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [markSeen])

  /** Starts a reply to `m` and puts the cursor in the composer. */
  function startReply(m: Message) {
    const el = list.current
    // The bar above the composer makes the list shorter: a reader at the end
    // stays at the end, so the message being answered stays in sight.
    keepAtEnd.current = !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 8
    setReplyTo(m)
    requestAnimationFrame(() => composer.current?.focus())
  }

  // A search result opened here: once the messages are in, scroll to it, then
  // take it out of the address (so opening the same result again works).
  const loaded = messages !== undefined
  const focused = useRef<string | null>(null)
  useEffect(() => {
    if (!focusId) {
      focused.current = null
      return
    }
    if (!loaded || focused.current === focusId) return
    focused.current = focusId
    void jumpTo(focusId).then(() => navigate(window.location.pathname, { replace: true }))
    // `jumpTo` reads the latest history through refs; only these start a jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, loaded])

  async function togglePin(m: Message) {
    const pin = !m.pinned
    try {
      await api.pin(m.id, pin)
      update((ms) => ms.map((x) => (x.id === m.id ? { ...x, pinned: pin } : x)))
      setPinsVersion((v) => v + 1)
      toast(pin ? t('communities.pinned') : t('communities.unpinned'))
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotChangeThePin'))
    }
  }

  /** Lights up a message in the list for a moment (ADR 0116: long enough to
   * find after looking away from the results); false if it is not there. */
  function flash(id: string) {
    const el = list.current && item(list.current, id)
    if (!el) return false
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.remove('flash')
    // Restart the animation even if it ran a moment ago.
    void el.offsetWidth
    el.classList.add('flash')
    window.setTimeout(() => el.classList.remove('flash'), FLASH_MS)
    return true
  }

  /** Shows a page in place of what is shown, starting fresh (nothing unseen). */
  function showPage(page: MessagePage) {
    anchor.current = null
    setUnseenIds([])
    setFirstUnseenId(undefined)
    setMoreUnreadAbove(false)
    setNewerArrived(false)
    setHistory({ messages: page.messages, hasMore: page.has_more, hasNewer: !!page.has_newer })
  }

  const nextFrame = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

  /**
   * Scrolls to a message (an original, a pin, a search result) and lights it
   * up. One not in the list opens with its surroundings, however old it is.
   */
  async function jumpTo(id: string) {
    if (flash(id)) return
    try {
      showPage(await api.list(channel.id, { around: id }))
      await nextFrame()
      if (!flash(id)) setMessage(t('communities.thatMessageCouldNotBe'))
    } catch {
      setMessage(t('communities.thatMessageCouldNotBe'))
    }
  }

  /**
   * Escape (keyboard shortcuts): everything here counts as read, the "new"
   * line goes, and the view goes to the end.
   */
  function markAllRead() {
    if (historyNow.current?.hasNewer) return void jumpToPresent()
    setUnseenIds([])
    setFirstUnseenId(undefined)
    setMoreUnreadAbove(false)
    setNewerArrived(false)
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }

  // Keys that work while nothing else has the focus (the main channel only,
  // not a thread's panel): Escape marks it read; typing starts a message.
  useEffect(() => {
    if (thread) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      // A message clicked (or moved to) holds the focus, but typing still writes.
      const idle =
        document.activeElement === document.body ||
        !!document.activeElement?.matches('li[data-message-id]')
      if (e.defaultPrevented || e.isComposing || !idle) return
      if (e.key === 'Escape') return markAllReadRef.current()
      const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey
      if (printable && composer.current && !composer.current.disabled)
        // Focused now, the key's character lands in the box.
        composer.current.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [thread])

  /** The latest messages again, scrolled to the end. */
  async function jumpToPresent() {
    try {
      showPage(await api.list(channel.id))
      await nextFrame()
      const el = list.current
      if (el) el.scrollTop = el.scrollHeight
    } catch {
      setMessage(t('communities.couldNotLoadMessages'))
    }
  }

  async function loadNewer() {
    if (!messages?.length) return
    try {
      const page = await api.list(channel.id, { after: messages[messages.length - 1].id })
      holdPlace(messages[messages.length - 1].id)
      setHistory((h) => withNewer(h, page))
      if (!page.has_newer) setNewerArrived(false)
    } catch {
      setMessage(t('communities.couldNotLoadNewerMessages'))
    }
  }

  async function loadOlder() {
    if (!messages?.length) return
    try {
      const page = await api.list(channel.id, messages[0].id)
      holdPlace(messages[0].id)
      setHistory((h) => withOlder(h, page))
    } catch {
      setMessage(t('communities.couldNotLoadOlderMessages'))
    }
  }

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
    // A card still being made is left out: sending does not wait for it.
    const card = linkDraft?.card && linkDraft.card !== 'loading' ? linkDraft.card : undefined
    const what = {
      text,
      files,
      replyTo,
      card: card && firstLink(text) === card.url ? card : undefined,
    }
    sendQueue.current = sendQueue.current.then(() => sendOne(what))
  }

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
      const sentMessage = await api.send(channel.id, toWire(what.text.trim(), customEmoji.list), {
        ...mentionsIn(what.text, people, canMentionEveryone),
        reply_to: what.replyTo?.id ?? null,
        ...(attachments.length ? { attachments } : {}),
        ...(link ? { link } : {}),
        ...(what.sticker ? { sticker: what.sticker.id } : {}),
      })
      // Your own message always brings you to the end.
      if (historyNow.current?.hasNewer) await jumpToPresent()
      else {
        scrollToEnd.current = true
        liveIds.current.add(sentMessage.id)
        update((ms) => merge(ms, [sentMessage]))
        setSent((n) => n + 1)
      }
      signal.reset()
      // Only what was sent goes: anything typed since stays in the box.
      setText((t) => (t === what.text ? '' : t))
      setFiles((f) => (f === what.files ? [] : f))
      setReplyTo((r) => (r === what.replyTo ? null : r))
      if (!what.gif && !what.voice && !what.sticker) setNoPreview([])
      setMessage(undefined)
      if (slowMode > 0) pace.start(slowMode)
    } catch (e) {
      setUploading(undefined)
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
    setSchedulingFrom(null)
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
      setNoPreview([])
      setMessage(undefined)
      toast(t('scheduled.scheduledFor', { when: whenAhead(when.toISOString()) }))
    } catch (e) {
      setMessage(
        e instanceof ApiError ? (e.field('text') ?? e.message) : t('scheduled.couldNotSchedule'),
      )
    }
  }

  /** A favorite GIF goes at once, alone; what is being written stays. */
  function sendVoice(voice: Recording) {
    setRecording(false)
    if (waiting) return
    const what = { text: '', files: [], replyTo, voice }
    sendQueue.current = sendQueue.current.then(() => sendOne(what))
  }

  function sendGif(gif: FavoriteGif) {
    setGifsAt(null)
    if (waiting) return
    const what = { text: '', files: [], replyTo, gif }
    sendQueue.current = sendQueue.current.then(() => sendOne(what))
  }

  function sendSticker(sticker: Sticker) {
    setGifsAt(null)
    if (waiting) return
    const what = { text: '', files: [], replyTo, sticker }
    sendQueue.current = sendQueue.current.then(() => sendOne(what))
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

  // Everyone but the writer and the people they blocked (ADR 0019).
  const blocked = useBlocked()
  const suggested: (Omit<EmojiSuggestion, 'glyph'> & {
    detail?: string
    glyph?: EmojiSuggestion['glyph']
  })[] = !typing
    ? []
    : typing.kind === 'mention'
      ? suggestions(
          people.filter((p) => p.id !== currentUserId && !blocked.has(p.id)),
          typing.query,
          canMentionEveryone,
        )
      : emojiGroups
        ? emojiSuggestions(typing.query, emojiGroups, customEmoji.list, tone)
        : []

  /** Follows the @word or :word before the caret. */
  function onComposerChange(value: string, caret: number) {
    setText(value)
    if (value.trim() && onTyping) signal.typed(onTyping)
    const mention = typingMention(value, caret)
    const emoji = mention ? null : typingEmoji(value, caret)
    setTyping(
      mention
        ? { kind: 'mention', ...mention, index: 0 }
        : emoji && { kind: 'emoji', ...emoji, index: 0 },
    )
  }

  /** Puts "@username " or the emoji in place of the word being typed. */
  function pickSuggestion(insert: string) {
    if (!typing) return
    const end = typing.start + 1 + typing.query.length
    const put = typing.kind === 'mention' ? `@${insert} ` : `${insert} `
    // Drawn at once, so the caret is in place before the next key.
    flushSync(() => {
      setText(`${text.slice(0, typing.start)}${put}${text.slice(end)}`)
      setTyping(null)
    })
    const caret = typing.start + put.length
    composer.current?.setSelectionRange(caret, caret)
  }

  /** The composer's emoji button: the emoji (or a community one's :name:) at the caret. */
  function insertEmoji(picked: string) {
    if (!emojiFor) return
    const id = customReactionId(picked)
    const found = id ? customEmoji.byId.get(id) : undefined
    const put = found ? `:${found.name}:` : picked
    const { start, end } = emojiFor
    flushSync(() => {
      setText((t) => `${t.slice(0, start)}${put}${t.slice(end)}`)
      setEmojiFor(null)
    })
    const caret = start + put.length
    composer.current?.focus()
    composer.current?.setSelectionRange(caret, caret)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Ctrl+B, Ctrl+I, Ctrl+U (ADR 0035).
    if (formatShortcut(event, onComposerChange)) return
    if (typing && suggested.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setTyping({
          ...typing,
          index: (typing.index + step + suggested.length) % suggested.length,
        })
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault()
        pickSuggestion(suggested[typing.index]?.insert ?? suggested[0].insert)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setTyping(null)
        return
      }
    }
    // Escape gives up the reply; with no reply, it marks the channel read.
    if (event.key === 'Escape' && replyTo) {
      event.preventDefault()
      setReplyTo(null)
      return
    }
    if (event.key === 'Escape' && !thread) {
      event.preventDefault()
      markAllRead()
      return
    }
    // Up in an empty box edits the user's last message.
    if (event.key === 'ArrowUp' && !text && files.length === 0 && !event.shiftKey) {
      const last = messages
        ?.slice()
        .reverse()
        .find(
          (m) =>
            m.author?.id === currentUserId &&
            !m.deleted &&
            !m.poll &&
            !m.sticker &&
            (m.edits_left ?? 1) > 0,
        )
      if (last) {
        event.preventDefault()
        setEditingId(last.id)
        return
      }
    }
    // Enter sends; Shift+Enter starts a new line.
    // On a touch keyboard Enter is a new line and the button sends (ADR 0164).
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !isTouch()) {
      event.preventDefault()
      send()
    }
  }

  /** The user's choices on a poll: shown at once, undone if the server refuses. */
  async function vote(m: Message, choices: number[]) {
    if (!m.poll) return
    const before = m.poll_votes ?? noVotes(m.poll)
    const set = (votes: PollVotes) =>
      update((ms) => ms.map((x) => (x.id === m.id ? { ...x, poll_votes: votes } : x)))
    // At once, so a second click builds on the first.
    set(withMyChoice(before, choices, currentUserId))
    try {
      await api.vote(m.id, choices)
    } catch (e) {
      set(before)
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotVote'))
    }
  }

  async function finishPoll(m: Message) {
    const group = m.poll?.kind === 'lfg'
    const asked = group
      ? await confirmAction(t('groups.closeThisGroup'), t('groups.close'))
      : await confirmAction(t('communities.endThisPollNowNo'), t('communities.endPoll'))
    if (!asked) return
    try {
      await api.endPoll(m.id)
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotEndThePoll'))
    }
  }

  /** Sends a group post (ADR 0118): the game is the message's text, the note is sealed with it. */
  async function sendGroup(game: string, group: GroupDraft) {
    if (pace.secondsLeft > 0)
      throw new Error(`Slow mode is on. You can send again in ${formatWait(pace.secondsLeft)}.`)
    const listed = wordFilter?.(filterText({ text: game, poll: { choices: [group.note] } }))
    if (listed) throw new Error(notAllowed(listed))
    const sentMessage = await api.send(channel.id, game, { poll: group })
    if (historyNow.current?.hasNewer) await jumpToPresent()
    else {
      scrollToEnd.current = true
      update((ms) => merge(ms, [sentMessage]))
      setSent((n) => n + 1)
    }
    if (slowMode > 0) pace.start(slowMode)
  }

  /** Sends a poll: the question is the message's text, the options are sealed with it. */
  async function sendPoll(question: string, poll: PollDraft) {
    if (pace.secondsLeft > 0)
      throw new Error(`Slow mode is on. You can send again in ${formatWait(pace.secondsLeft)}.`)
    const listed = wordFilter?.(filterText({ text: question, poll: { choices: poll.options } }))
    if (listed) throw new Error(notAllowed(listed))
    const sentMessage = await api.send(channel.id, toWire(question, customEmoji.list), {
      ...mentionsIn(question, people, canMentionEveryone),
      poll,
    })
    if (historyNow.current?.hasNewer) await jumpToPresent()
    else {
      scrollToEnd.current = true
      update((ms) => merge(ms, [sentMessage]))
      setSent((n) => n + 1)
    }
    if (slowMode > 0) pace.start(slowMode)
  }

  /** Puts or takes back the user's reaction; shown at once, undone if the server refuses. */
  async function toggleReaction(m: Message, emoji: string) {
    const mine = m.reactions?.find((r) => r.emoji === emoji)?.me ?? false
    const change = (added: boolean) =>
      update((ms) =>
        ms.map((x) =>
          x.id === m.id
            ? { ...x, reactions: applyReaction(x.reactions ?? [], { emoji, added, mine: true }) }
            : x,
        ),
      )
    change(!mine)
    // Added: it leads the quick reactions next time (ADR 0119).
    if (!mine) rememberReaction(emoji)
    try {
      await api.react(m.id, emoji, !mine)
    } catch (e) {
      change(mine)
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotSaveTheReaction'))
    }
  }

  // Back online (ADR 0101): "Could not connect" no longer holds.
  useConnectionBack(() => {
    const stale = [t('api.couldNotConnect'), t('communities.couldNotLoadMessages')]
    setMessage((m) => (m && stale.includes(m) ? undefined : m))
    setBackOnline((n) => n + 1)
  })

  const problem =
    wait.secondsLeft > 0
      ? t('communities.youCanSendAgainIn', { waitReason, value: formatWait(wait.secondsLeft) })
      : message

  // The people each message can mention, for highlighting them by name.
  const usernames = useMemo(
    () =>
      new Map(
        people.flatMap((p) =>
          p.username
            ? [[p.id, { username: p.username, display_name: p.display_name }] as const]
            : [],
        ),
      ),
    [people],
  )
  const unseenSet = new Set(unseenIds)
  // Changes with the day, so "Today" and "Yesterday" on the rows stay right.
  const today = new Date().toDateString()

  // What the rows do, through one object that never changes: a row draws
  // again only when its own message or marks change, not on every key typed
  // in the composer (ADR 0061).
  const latest = useRef<RowActions>(null!)
  latest.current = {
    reply: startReply,
    openThread: (m) => threads?.onOpen(m),
    togglePin: (m) => void togglePin(m),
    pickReaction: (id, anchor) => setPicking({ id, anchor }),
    toggleSaved: (m, save) => {
      if (!savedKind) return
      void toggleSaved(savedKind, m.id, save).then(
        () => toast(save ? t('communities.saved') : t('communities.removedFromSaved')),
        (e) => setMessage(e instanceof ApiError ? e.message : t('communities.couldNotSaveIt')),
      )
    },
    remind: (id, anchor) => setReminding({ id, anchor }),
    showHistory: (id, anchor) => setHistoryOf({ id, anchor }),
    forward: setForwarding,
    startEdit: setEditingId,
    report: (m) => onReport?.(m),
    openPerson: (person, anchor) => onOpenPerson?.(person, anchor),
    openMention: (username, anchor) => {
      const p = people.find((x) => x.username?.toLowerCase() === username.toLowerCase())
      if (p) onOpenPerson?.(p, anchor)
    },
    remove: (m) => void remove(m),
    showAnyway: (id) => setShownAnyway((s) => new Set(s).add(id)),
    saveEdit: (id, value) =>
      api.edit(id, toWire(value, customEmoji.list), mentionsIn(value, people, canMentionEveryone)),
    editDone: (edited) => {
      if (edited) update((ms) => ms.map((x) => (x.id === edited.id ? withReactions(edited, x) : x)))
      const id = editingId
      setEditingId(undefined)
      // The edit box goes away: the focus goes back to its message, not the page.
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body || !id) return
        list.current?.querySelector<HTMLElement>(`li[data-message-id="${id}"]`)?.focus()
      })
    },
    jumpTo: (id) => void jumpTo(id),
    copy: (m) =>
      void navigator.clipboard?.writeText(toTyped(m.text)).then(
        () => toast(t('phone.copied')),
        () => undefined,
      ),
    closeSheet: () => setSheetFor(null),
    vote: (m, choices) => void vote(m, choices),
    finishPoll: (m) => void finishPoll(m),
    pollVoters: (id, option) => api.pollVoters(id, option),
    personOf: (id) => {
      const p = people.find((x) => x.id === id)
      return (
        p && {
          id,
          display_name: p.display_name,
          avatar: 'avatar' in p ? (p.avatar as number | null) : null,
        }
      )
    },
    reactors: (id, emoji) => api.reactors(id, emoji),
    toggleReaction: (m, emoji) => void toggleReaction(m, emoji),
  }
  const [rowActions] = useState(() => forwardTo(latest))
  // A finger held on a message opens what can be done with it (ADR 0164).
  const section = useRef<HTMLElement>(null)
  const held = useRef((el: HTMLElement) => {
    if (!el.classList.contains('deleted')) setSheetFor(el.dataset.messageId ?? null)
  })
  useLongPress(section, 'li[data-message-id]', held)

  // Moving through the messages with the keyboard (ADR 0086).
  const keysHintId = useId()
  useLayoutEffect(() => {
    if (list.current) keepTabStop(list.current)
  }, [messages])
  const onListKey = (e: KeyboardEvent<HTMLOListElement>) => {
    if (!list.current) return
    onMessageKey(e, list.current, {
      reply: (id) => {
        const m = messages?.find((x) => x.id === id)
        if (m && !m.deleted && !closed) rowActions.reply(m)
      },
      edit: (id) => {
        const m = messages?.find((x) => x.id === id)
        const mine = !!m && !m.deleted && m.author?.id === currentUserId && !m.poll && !m.sticker
        if (mine && (m.edits_left ?? 1) > 0) rowActions.startEdit(id)
      },
      toComposer: () => {
        const box = composer.current
        if (!box || box.disabled) return false
        box.focus()
        return true
      },
    })
  }

  // The media gallery (ADR 0162), beside the channel, shows this one's files.
  const withFiles = api.files
  const page =
    source?.kind === 'channel'
      ? `/c/${source.communityId}/${channel.id}`
      : `/messages/${channel.id}`
  useEffect(() => {
    if (thread || !withFiles) return
    return setMediaPlace({ id: channel.id, title, page, files: withFiles, generation, subscribe })
  }, [thread, withFiles, channel.id, title, page, generation, subscribe])

  async function remove(m: Message) {
    if (!(await confirmAction(t('communities.deleteThisMessage'), t('ui.deleteIt')))) return
    try {
      await api.remove(m.id)
      update((ms) => ms.filter((c) => c.id !== m.id))
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotDeleteTheMessage'))
    }
  }

  return (
    <section
      ref={section}
      className="text-channel"
      aria-label={title}
      onDragOver={(e) => {
        if (!closed && e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (closed || e.dataTransfer.files.length === 0) return
        e.preventDefault()
        addFiles(e.dataTransfer.files)
      }}
    >
      <header className="main-header">
        {headerStart}
        <h1>
          {icon}
          {title}
        </h1>
        <span className="topic">{subtitle}</span>
        {phone && headerAction}
        <ToolSheet label={t('phone.more')} news={threadsUnread > 0}>
          {threads && (
            <button
              type="button"
              className="icon-button with-badge"
              aria-label={
                threadsUnread > 0
                  ? t('communities.threadsWithNewReplies', { threadsUnread })
                  : t('communities.threads')
              }
              aria-haspopup="dialog"
              aria-expanded={!!threadsAnchor}
              title={t('communities.threads')}
              onClick={(e) => {
                if (threadsAnchor) return setThreadsAnchor(null)
                setThreadsAnchor(e.currentTarget)
                setThreadList(undefined)
                threads
                  .list()
                  .then((ts) => {
                    setThreadList(ts)
                    setThreadsUnread(unreadThreads(ts))
                  })
                  .catch(() => setThreadList('error'))
              }}
            >
              <Icon name="thread" />
              {threadsUnread > 0 && <span className="icon-badge">{threadsUnread}</span>}
            </button>
          )}
          {!thread && (
            <button
              type="button"
              className="icon-button"
              aria-label={t('communities.pinnedMessages')}
              aria-haspopup="dialog"
              aria-expanded={!!pinsAnchor}
              title={t('communities.pinnedMessages')}
              onClick={(e) => setPinsAnchor(pinsAnchor ? null : e.currentTarget)}
            >
              <Icon name="pin" />
            </button>
          )}
          {!thread && api.files && <MediaButton />}
          {!phone && headerAction}
          {headerEnd}
        </ToolSheet>
      </header>
      {/* A watched screen under the header, the chat below (ADR 0103); not
          in a thread's panel beside the channel. */}
      {!thread && <StreamSlot place={channel.id} />}
      {notice}
      {Array.isArray(pins) && pins.length > 0 && (
        <PinnedBar pins={pins} onJump={(id) => void jumpTo(id)} />
      )}
      {messages === undefined ? (
        <Skeleton
          kind="messages"
          label={t('communities.loadingMessages')}
          className="messages-loading"
        />
      ) : messages.length === 0 ? (
        intro ? (
          // The start says it all ("This is the start of #general"): no
          // second "No messages yet" under it (ADR 0094).
          <div className="messages-start-only">{intro}</div>
        ) : (
          <EmptyState className="empty">
            <p>{t('communities.noMessagesYetSayHello')}</p>
          </EmptyState>
        )
      ) : (
        <div className="messages-wrap">
          <ol
            className="messages"
            aria-label={t('communities.messages')}
            aria-describedby={keysHintId}
            data-region="messages"
            ref={list}
            onScroll={onScroll}
            onKeyDown={onListKey}
            onFocus={(e) => {
              // The message last in use is where Tab and F6 come back to.
              const row = (e.target as HTMLElement).closest<HTMLElement>('li[data-message-id]')
              if (row && list.current) setTabStop(list.current, row)
            }}
          >
            {history?.hasMore ? (
              <li className="load-older">
                <button type="button" className="secondary" onClick={() => void loadOlder()}>
                  {t('communities.loadOlderMessages')}
                </button>
              </li>
            ) : (
              intro && <li className="messages-start">{intro}</li>
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1]
              // A thin line with the day starts each calendar day (ADR 0093).
              const newDay = !prev || dayOf(prev.inserted_at) !== dayOf(m.inserted_at)
              // A reply always shows its header, under the quote of the original.
              const grouped =
                !!prev &&
                !m.reply_to &&
                // A call's line stands alone (ADR 0110).
                !prev.call &&
                // A thread's first reply starts under its first message.
                prev.id !== thread &&
                !newDay &&
                prev.author?.id === m.author?.id &&
                // A webhook's posts group by the name they came with (ADR 0123).
                prev.webhook?.name === m.webhook?.name &&
                m.id !== firstUnseenId &&
                new Date(m.inserted_at).getTime() - new Date(prev.inserted_at).getTime() < GROUP_MS
              // A mention from someone the reader blocked does not stand out.
              const mentionsMe =
                m.author?.id !== currentUserId &&
                !blocked.has(m.author?.id ?? '') &&
                (!!m.mention || (m.mentions ?? []).includes(currentUserId))
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    // A list item of its own (a list may hold only those),
                    // read out as the day; not a message, so no message id.
                    // The day's first message the reader had not seen: "New"
                    // sits on the day's line, not on a second line under it
                    // (ADR 0145).
                    <li className={m.id === firstUnseenId ? 'day-divider with-new' : 'day-divider'}>
                      <span>{dayLabel(m.inserted_at)}</span>
                      {m.id === firstUnseenId && (
                        <span className="day-new">{t('communities.newMark')}</span>
                      )}
                    </li>
                  )}
                  {m.call ? (
                    <CallLine message={m} currentUserId={currentUserId} />
                  ) : (
                    <MessageRow
                      m={m}
                      grouped={grouped}
                      mentionsMe={mentionsMe}
                      firstUnseen={m.id === firstUnseenId}
                      arrived={liveIds.current.has(m.id)}
                      unseen={unseenSet.has(m.id)}
                      threadRoot={m.id === thread}
                      threadOpen={m.id === openThreadId}
                      saved={!!savedKind && isSaved(savedKind, m.id)}
                      reminder={savedKind && reminderAt(savedKind, m.id)}
                      editing={editingId === m.id}
                      isHidden={hidden(m)}
                      sheet={sheetFor === m.id}
                      today={today}
                      currentUserId={currentUserId}
                      usernames={usernames}
                      wordFilter={wordFilter}
                      canPin={canPin}
                      canDeleteAny={canDeleteAny}
                      canSeeHistory={
                        !!api.history && (m.author?.id === currentUserId || canDeleteAny)
                      }
                      canSave={!!savedKind}
                      canForward={!!source}
                      canReport={!!onReport}
                      canOpenPerson={!!onOpenPerson}
                      hasThreads={!!threads}
                      closed={!!closedBy}
                      actions={rowActions}
                    />
                  )}
                </Fragment>
              )
            })}
            {history?.hasNewer && (
              <li className="load-older">
                <button type="button" className="secondary" onClick={() => void loadNewer()}>
                  {t('communities.loadNewerMessages')}
                </button>
              </li>
            )}
          </ol>
          <p id={keysHintId} className="visually-hidden">
            {t('communities.messageKeysHint')}
          </p>
          {history?.hasNewer && (
            <button
              type="button"
              className={newerArrived ? 'new-messages' : 'new-messages secondary'}
              onClick={() => void jumpToPresent()}
            >
              {newerArrived
                ? t('communities.newMessagesJumpToPresent')
                : t('communities.jumpToPresent')}{' '}
              ↓
            </button>
          )}
          {!history?.hasNewer && unseenIds.length > 0 && unseenOut > 0 && (
            <button type="button" className="new-messages" onClick={jumpToFirstUnseen}>
              {moreAbove
                ? t('communities.newMessagesMore', { count: unseenIds.length })
                : t('communities.newMessages', { count: unseenIds.length })}{' '}
              ↓
            </button>
          )}
        </div>
      )}
      {threadsAnchor && threads && (
        <Popover
          anchor={threadsAnchor}
          label={t('communities.threads')}
          className="pins-popover"
          onClose={() => setThreadsAnchor(null)}
        >
          <ThreadsPanel
            threads={threadList}
            onOpen={(m) => {
              setThreadsAnchor(null)
              threads.onOpen(m)
            }}
          />
        </Popover>
      )}
      {pinsAnchor && (
        <Popover
          anchor={pinsAnchor}
          label={t('communities.pinnedMessages')}
          className="pins-popover"
          onClose={() => setPinsAnchor(null)}
        >
          <PinsPanel
            pins={pins}
            canPin={canPin}
            onJump={(id) => {
              setPinsAnchor(null)
              void jumpTo(id)
            }}
            onUnpin={(m) => void togglePin({ ...m, pinned: true })}
          />
        </Popover>
      )}
      {historyOf && api.history && (
        <EditHistoryPopover
          anchor={historyOf.anchor}
          message={messages?.find((m) => m.id === historyOf.id)}
          load={api.history}
          shownTo={api.historyShownTo ?? 'author'}
          onClose={() => setHistoryOf(null)}
        />
      )}
      {schedulingFrom && (
        <Popover
          anchor={schedulingFrom}
          side="above"
          align="end"
          label={t('scheduled.scheduleMessage')}
          className="reminder-popover schedule-popover"
          onClose={() => setSchedulingFrom(null)}
        >
          <p className="schedule-title">{t('scheduled.scheduleMessage')}</p>
          <ReminderChoices
            pickLabel={t('scheduled.sendAt')}
            setLabel={t('scheduled.schedule')}
            onSet={(when) => void scheduleDraft(when)}
          />
        </Popover>
      )}
      {reminding && savedKind && (
        <Popover
          anchor={reminding.anchor}
          label={t('reminders.remindMe')}
          className="reminder-popover"
          onClose={() => setReminding(null)}
        >
          <ReminderChoices
            at={reminderAt(savedKind, reminding.id)}
            onSet={(at) => {
              const { id } = reminding
              setReminding(null)
              void changeReminder(savedKind, id, at).then(
                () => toast(t('reminders.willRemind', { when: whenAhead(at.toISOString()) })),
                (e) => setMessage(e instanceof ApiError ? e.message : t('reminders.couldNotSetIt')),
              )
            }}
            onCancel={() => {
              const { id } = reminding
              setReminding(null)
              void changeReminder(savedKind, id, null).then(
                () => toast(t('reminders.cancelled')),
                (e) => setMessage(e instanceof ApiError ? e.message : t('reminders.couldNotSetIt')),
              )
            }}
          />
        </Popover>
      )}
      {picking && (
        <Popover
          anchor={picking.anchor}
          label={t('communities.addReaction')}
          className="reaction-popover"
          onClose={() => setPicking(null)}
        >
          <ReactionChoices
            onPick={(emoji) => {
              const m = messages?.find((x) => x.id === picking.id)
              setPicking(null)
              // Picking one already there takes it back only from its own button.
              if (m && !m.reactions?.find((r) => r.emoji === emoji)?.me)
                void toggleReaction(m, emoji)
            }}
          />
        </Popover>
      )}
      {/* The composer, and above its top right corner any problem (sending too
          fast, a refused send): floating, so nothing below or around it moves.
          The composer's border turns red while there is one (Burak's choice). */}
      <div className="composer-area" ref={measureComposer}>
        {/* Who else is typing: floating at the top left, so nothing moves (ADR 0022). */}
        <p className="typing-indicator" aria-live="polite">
          {typingNow && !closed && (
            <>
              <span className="typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="text">{typingNow}</span>
            </>
          )}
        </p>
        {problem && (
          <p className="composer-error" role="alert">
            {problem}
          </p>
        )}
        {/* Messages waiting to go here (ADR 0121), above what is being written. */}
        {!closed && api.scheduling && (
          <ScheduledBar items={scheduledHere} prepare={prepareScheduled} typed={toTyped} />
        )}
        {files.length > 0 && !closed && (
          <PendingFiles
            files={files}
            disabled={sending}
            onRemove={(i) => setFiles((all) => all.filter((_, k) => k !== i))}
          />
        )}
        {linkDraft?.card && !closed && (
          <div className="link-draft">
            {linkDraft.card === 'loading' ? (
              <p className="muted link-draft-loading" role="status">
                {t('communities.makingAPreviewOfThe')}
              </p>
            ) : (
              <LinkCard
                link={linkDraft.card}
                onRemove={() => {
                  setNoPreview((urls) => [...urls, linkDraft.url])
                  setLinkDraft(undefined)
                }}
              />
            )}
          </div>
        )}
        {replyTo && !closed && (
          <div className="reply-bar">
            <span className="reply-bar-what">
              {t('communities.replyingTo')}{' '}
              <strong>{replyTo.author?.display_name ?? t('communities.deletedUser')}</strong>{' '}
              <span className="reply-bar-quote">
                {previewOf({ ...replyTo, voice: replyTo.attachments?.some(isVoice) })}
              </span>
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label={t('communities.cancelTheReply')}
              title={t('communities.cancelEscape')}
              onClick={() => setReplyTo(null)}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {forwarding && source && (
          <ForwardDialog
            message={forwarding}
            origin={originOf(forwarding, channel.name, source)}
            currentUserId={currentUserId}
            onClose={() => setForwarding(null)}
          />
        )}
        {closed ? (
          <p className="composer-closed" role="note">
            {closed}
          </p>
        ) : (
          <>
            {recording ? (
              <VoiceRecorder onSend={sendVoice} onClose={() => setRecording(false)} />
            ) : (
              <form
                className={problem ? 'composer has-error' : 'composer'}
                onSubmit={(e) => send(e)}
                aria-label={t('communities.sendAMessage')}
              >
                {typing && suggested.length > 0 && (
                  <ul
                    className="mention-suggestions"
                    role="listbox"
                    aria-label={
                      typing.kind === 'mention'
                        ? t('communities.mentionSomeone')
                        : t('communities.emoji')
                    }
                  >
                    {suggested.map((s, i) => (
                      <li
                        key={s.key}
                        role="option"
                        aria-selected={i === typing.index}
                        // mousedown: keep the focus in the text box.
                        onMouseDown={(e) => {
                          e.preventDefault()
                          pickSuggestion(s.insert)
                        }}
                      >
                        {s.glyph !== undefined && (
                          <span className="suggestion-glyph" aria-hidden="true">
                            {typeof s.glyph === 'string' ? (
                              s.glyph
                            ) : (
                              <CustomEmojiImage emoji={s.glyph} label={false} />
                            )}
                          </span>
                        )}
                        <strong>{s.label}</strong>
                        {s.detail && <span className="muted">{s.detail}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <ToolSheet label={t('phone.addToMessage')} icon="plus">
                  <button
                    type="button"
                    className="icon-button attach-button"
                    aria-label={t('communities.addFiles')}
                    title={t('communities.addFilesUpTo5')}
                    disabled={sending}
                    onClick={() => fileInput.current?.click()}
                  >
                    <Icon name="paperclip" />
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files) addFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    className="icon-button poll-button"
                    aria-label={t('communities.createAPoll')}
                    aria-haspopup="dialog"
                    title={t('communities.poll')}
                    onClick={() => setMakingPoll(true)}
                  >
                    <Icon name="poll" />
                  </button>
                  {canGroup && (
                    <button
                      type="button"
                      className="icon-button group-button"
                      aria-label={t('groups.lookForAGroup')}
                      aria-haspopup="dialog"
                      title={t('groups.lookForAGroupShort')}
                      onClick={() => setMakingGroup(true)}
                    >
                      <Icon name="gamepad" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button gif-button"
                    aria-label={t('communities.sendAGif')}
                    aria-haspopup="dialog"
                    aria-expanded={!!gifsAt}
                    title={t('communities.gif')}
                    onClick={(e) => setGifsAt(gifsAt ? null : e.currentTarget)}
                  >
                    <span className="gif-button-label">{t('communities.gif')}</span>
                  </button>
                  {phone && api.scheduling && text.trim() && files.length === 0 && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t('scheduled.scheduleMessage')}
                      disabled={sending || waiting}
                      onClick={(e) => setSchedulingFrom(e.currentTarget)}
                    >
                      <Icon name="clock" />
                    </button>
                  )}
                </ToolSheet>
                <button
                  type="button"
                  className="icon-button emoji-button"
                  aria-label={t('communities.addEmoji')}
                  aria-haspopup="dialog"
                  aria-expanded={!!emojiFor}
                  title={t('communities.emoji')}
                  onClick={(e) => {
                    const box = composer.current
                    setEmojiFor(
                      emojiFor
                        ? null
                        : {
                            anchor: e.currentTarget,
                            start: box?.selectionStart ?? text.length,
                            end: box?.selectionEnd ?? text.length,
                          },
                    )
                  }}
                >
                  <Icon name="smile" />
                </button>
                <button
                  type="button"
                  className="icon-button mic-button"
                  aria-label={t('communities.recordAVoiceMessage')}
                  title={t('communities.voiceMessageUpTo3')}
                  disabled={sending || wait.secondsLeft > 0}
                  onClick={() => setRecording(true)}
                >
                  <Icon name="mic" />
                </button>
                <textarea
                  onPaste={(e) => {
                    if (e.clipboardData.files.length === 0) return
                    e.preventDefault()
                    addFiles(e.clipboardData.files)
                  }}
                  ref={composer}
                  data-region="composer"
                  aria-label={composerLabel ?? t('communities.message2', { composerName: title })}
                  placeholder={composerLabel ?? t('communities.message2', { composerName: title })}
                  value={text}
                  maxLength={MAX_MESSAGE}
                  rows={1}
                  // A textarea may not take aria-expanded (ARIA in HTML); the
                  // list it suggests from is announced by aria-autocomplete.
                  aria-autocomplete="list"
                  onChange={(e) => onComposerChange(e.target.value, e.target.selectionStart)}
                  onKeyDown={onKeyDown}
                  onBlur={() => setTyping(null)}
                />
                <div className="send-split">
                  <button
                    type="submit"
                    disabled={sending || waiting}
                    // Dim until there is something to send (ADR 0093).
                    className={!text.trim() && files.length === 0 ? 'nothing-yet' : undefined}
                  >
                    {uploading ??
                      (phone ? (
                        <>
                          <Icon name="send" />
                          <span className="visually-hidden">{t('phone.send')}</span>
                        </>
                      ) : (
                        t('communities.send')
                      ))}
                  </button>
                  {api.scheduling && !phone && (
                    <button
                      type="button"
                      className={
                        !text.trim() || files.length > 0
                          ? 'schedule-button nothing-yet'
                          : 'schedule-button'
                      }
                      aria-label={t('scheduled.scheduleMessage')}
                      title={
                        files.length > 0 ? t('scheduled.onlyText') : t('scheduled.scheduleMessage')
                      }
                      aria-haspopup="dialog"
                      aria-expanded={!!schedulingFrom}
                      disabled={sending || waiting || files.length > 0 || !text.trim()}
                      onClick={(e) => setSchedulingFrom(e.currentTarget)}
                    >
                      <Icon name="chevron" />
                    </button>
                  )}
                </div>
              </form>
            )}
            <p className="composer-hint">
              {recording
                ? t('communities.escapeCancelsARecordingStops')
                : t('communities.enterToSendShiftEnter')}
              {slowMode > 0 && !recording && (
                <span className="slow-mode-hint" aria-live="polite">
                  <Icon name="clock" />
                  {pace.secondsLeft > 0
                    ? t('communities.slowModeYouCanSend', { value: formatWait(pace.secondsLeft) })
                    : t('communities.slowModeOneMessageEvery', { value: paceLabel(slowMode) })}
                </span>
              )}
            </p>
            {makingPoll && <PollDialog onSend={sendPoll} onClose={() => setMakingPoll(false)} />}
            {makingGroup && (
              <GroupDialog onSend={sendGroup} onClose={() => setMakingGroup(false)} />
            )}
            {gifsAt && (
              <Popover
                anchor={gifsAt}
                around={gifsAt.closest<HTMLElement>('.composer')}
                side="above"
                label={t('communities.gifs')}
                className="gif-popover"
                onClose={() => setGifsAt(null)}
              >
                <GifPicker
                  onPick={sendGif}
                  {...(canSticker
                    ? {
                        stickers: stickers.list,
                        onSticker: sendSticker,
                        onAddStickers: addStickers,
                      }
                    : {})}
                />
              </Popover>
            )}
            {emojiFor && (
              <Popover
                anchor={emojiFor.anchor}
                around={emojiFor.anchor.closest<HTMLElement>('.composer')}
                side="above"
                label={t('communities.emoji')}
                className="reaction-popover composer-emoji"
                onClose={() => setEmojiFor(null)}
              >
                <EmojiPicker onPick={insertEmoji} />
              </Popover>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/**
 * One reaction: clicking puts or takes back the user's; pointing at it or
 * focusing it shows who reacted (asked from the server the first time).
 */
function ReactionButton({
  reaction: r,
  load,
  onToggle,
}: {
  reaction: Reaction
  load: () => Promise<Reactors>
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const [who, setWho] = useState<{ count: number; text: string } | null>(null)
  const [open, setOpen] = useState(false)
  const tip = useId()
  const customId = customReactionId(r.emoji)
  const custom = useCustomEmojiView().byId.get(customId ?? '')
  const name = custom ? `:${custom.name}:` : r.emoji

  const show = () => {
    setOpen(true)
    // Ask again when the count changed since.
    if (who?.count === r.count) return
    load()
      .then((reactors) => setWho({ count: r.count, text: reactorsText(reactors) }))
      .catch(() => undefined)
  }

  if (customId && !custom) return null
  return (
    <span className="reaction-wrap">
      <button
        type="button"
        className={r.me ? 'reaction mine' : 'reaction'}
        aria-pressed={r.me}
        aria-label={`${name} ${r.count}${r.me ? t('communities.includingYou') : ''}`}
        aria-describedby={open && who ? tip : undefined}
        onClick={onToggle}
        onMouseEnter={show}
        onMouseLeave={() => setOpen(false)}
        onFocus={show}
        onBlur={() => setOpen(false)}
      >
        <span aria-hidden="true">
          {custom ? <CustomEmojiImage emoji={custom} label={false} /> : r.emoji}
        </span>{' '}
        {/* Drawn anew when the count changes, so it ticks (ADR 0068). */}
        <span key={r.count} className="reaction-count">
          {r.count}
        </span>
      </button>
      {open && who && (
        <span id={tip} role="tooltip" className="reaction-tooltip">
          {t('communities.reactedWith', { text: who.text, name })}
        </span>
      )}
    </span>
  )
}

/** A sticker message (ADR 0065): the community's picture, large; or a note once deleted. */
function MessageSticker({ id }: { id: string }) {
  const { t } = useTranslation()
  const { byId, loaded } = useStickerView()
  const [pointed, setPointed] = useState(false)
  const sticker = byId.get(id)
  if (!sticker)
    return loaded ? (
      <p className="message-text sticker-gone">{t('communities.stickerRemoved')}</p>
    ) : (
      <span className="message-sticker sticker-loading" style={{ width: 160, height: 160 }} />
    )
  return (
    <span
      className="message-sticker"
      onMouseEnter={() => setPointed(true)}
      onMouseLeave={() => setPointed(false)}
    >
      <StickerImage sticker={sticker} active={pointed} square={false} />
    </span>
  )
}

/** A message in one line: its text, or what it holds. */
function previewOf(m: { text?: string | null; sticker?: unknown; voice?: unknown }) {
  return (
    plainText(m.text ?? '') ||
    (m.sticker
      ? translate('communities.sticker')
      : m.voice
        ? translate('communities.voiceMessage2')
        : translate('communities.attachment'))
  ).replace(/\s+/g, ' ')
}

/** The original a reply answers: its author and first line; a click jumps to it. */
function ReplyQuote({ reply, onJump }: { reply: ReplyPreview; onJump: (id: string) => void }) {
  const { t } = useTranslation()
  if (reply.deleted)
    return <p className="reply-quote deleted">{t('communities.originalMessageWasDeleted')}</p>
  const name = reply.author?.display_name ?? t('communities.deletedUser')
  const shown = previewOf(reply)
  return (
    <button
      type="button"
      className="reply-quote"
      // The name holds the visible text (WCAG 2.5.3, ADR 0059).
      aria-label={t('communities.replyToShowTheOriginal', { name, shown })}
      onClick={() => onJump(reply.id)}
    >
      <Avatar
        id={reply.author?.id ?? 'deleted'}
        name={name}
        avatar={reply.author?.avatar}
        size="small"
      />
      <strong>{name}</strong> <span className="text">{shown}</span>
    </button>
  )
}

/**
 * The quick reactions, the user's recent ones first (ADR 0119; a community
 * emoji only in its community), and every emoji behind "More".
 */
function ReactionChoices({ onPick }: { onPick: (emoji: string) => void }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const { byId } = useCustomEmojiView()
  // Read once as it opens: picking does not reorder the row under the pointer.
  const [quick] = useState(() =>
    quickReactions((e) => {
      const id = customReactionId(e)
      return !id || byId.has(id)
    }),
  )
  return (
    <div className="reaction-choices">
      <div className="quick-reactions">
        {quick.map((emoji) => {
          const custom = byId.get(customReactionId(emoji) ?? '')
          return (
            <button
              key={emoji}
              type="button"
              aria-label={t('communities.reactWith', {
                emoji: custom ? `:${custom.name}:` : emoji,
              })}
              title={custom ? `:${custom.name}:` : undefined}
              onClick={() => onPick(emoji)}
            >
              {custom ? <CustomEmojiImage emoji={custom} label={false} /> : emoji}
            </button>
          )
        })}
        <button
          type="button"
          className="icon-button"
          aria-label={t('communities.moreEmoji')}
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
        >
          <Icon name="plus" />
        </button>
      </div>
      {all && <EmojiPicker onPick={onPick} />}
    </div>
  )
}

/** Changed and left by a click elsewhere, by message: there again next time. */
const leftEdits = new Map<string, string>()

/**
 * Edits the user's own message in place: Enter saves, Escape cancels wherever
 * the focus is, and so does a click elsewhere, which keeps what was changed
 * for the next time (ADR 0179).
 */
function EditBox({
  message,
  edit,
  onDone,
  wordFilter,
}: {
  message: Message
  edit: (id: string, text: string) => Promise<Message>
  onDone: (edited?: Message) => void
  wordFilter?: (text: string) => string | null
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(() => leftEdits.get(message.id) ?? toTyped(message.text))
  const [error, setError] = useState<string>()
  const box = useRef<HTMLDivElement>(null)

  const leave = useRef<(keep: boolean) => void>(() => {})
  useEffect(() => {
    leave.current = (keep) => {
      if (keep && text !== toTyped(message.text)) leftEdits.set(message.id, text)
      else leftEdits.delete(message.id)
      onDone()
    }
  })
  useEffect(() => {
    // What is open over the page (a menu, a dialog) has the key and the click first.
    const over = '[role="dialog"], [role="alertdialog"]'
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector(over)) return
      // Not also "all read" or the end of a reply.
      e.preventDefault()
      e.stopPropagation()
      leave.current(false)
    }
    const onDown = (e: globalThis.MouseEvent) => {
      const at = e.target as Element
      if (box.current?.contains(at) || at.closest?.(over)) return
      // A scroll bar: the user looks around while editing.
      const { left } = at.getBoundingClientRect()
      if (at.clientWidth > 0 && e.clientX - left > at.clientLeft + at.clientWidth) return
      leave.current(true)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
    }
  }, [])

  async function save() {
    const problem = messageError(text)
    if (problem) return setError(problem)
    if (text.trim() === toTyped(message.text)) return leave.current(false)
    const listed = wordFilter?.(text)
    if (listed) return setError(notAllowed(listed))
    try {
      const edited = await edit(message.id, text.trim())
      leftEdits.delete(message.id)
      onDone(edited)
    } catch (e) {
      setError(
        e instanceof ApiError
          ? (e.field('text') ?? e.message)
          : t('communities.couldNotSaveTheEdit'),
      )
    }
  }

  return (
    <div className="edit-box" ref={box}>
      <textarea
        aria-label={t('communities.editMessage')}
        value={text}
        maxLength={MAX_MESSAGE}
        rows={2}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (formatShortcut(e, setText)) return
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
      />
      <span className="muted">
        {t('communities.enterToSaveEscapeTo')}{' '}
        {message.edits_left === 1
          ? t('communities.lastEdit')
          : t('communities.editsLeft', { count: message.edits_left ?? 3 })}
      </span>
      <FormMessage reserve={false} text={error} />
    </div>
  )
}

/** A forwarded copy's content (ADR 0043): marked, behind one bar, with its origin. */
function wrapForwarded(m: Message, content: ReactNode) {
  if (!m.forwarded || m.deleted) return content
  return (
    <div className="forwarded-content">
      <ForwardedMark />
      {content}
      <ForwardedFrom forwarded={m.forwarded} />
    </div>
  )
}

/** What a message row can do; see `rowActions` in `TextChannel`. */
type RowActions = {
  reply: (m: Message) => void
  openThread: (m: Message) => void
  togglePin: (m: Message) => void
  pickReaction: (id: string, anchor: HTMLElement) => void
  /** Opens "Remind me" on a message (ADR 0120). */
  remind: (id: string, anchor: HTMLElement) => void
  /** Opens a message's edit history (ADR 0122). */
  showHistory: (id: string, anchor: HTMLElement) => void
  toggleSaved: (m: Message, save: boolean) => void
  forward: (m: Message) => void
  startEdit: (id: string) => void
  report: (m: Message) => void
  openPerson: (person: CardPerson, anchor: HTMLElement) => void
  openMention: (username: string, anchor: HTMLElement) => void
  remove: (m: Message) => void
  showAnyway: (id: string) => void
  saveEdit: (id: string, text: string) => Promise<Message>
  editDone: (edited?: Message) => void
  jumpTo: (id: string) => void
  copy: (m: Message) => void
  closeSheet: () => void
  vote: (m: Message, choices: number[]) => void
  finishPoll: (m: Message) => void
  pollVoters: (id: string, option: number) => Promise<Reactors>
  /** A person of this place, for a group post's places (ADR 0118). */
  personOf: (id: string) => GroupPerson | undefined
  reactors: (id: string, emoji: string) => Promise<Reactors>
  toggleReaction: (m: Message, emoji: string) => void
}

/** An object whose functions always call the newest ones in `ref`. */
function forwardTo(ref: { current: RowActions }): RowActions {
  return new Proxy({} as RowActions, {
    get:
      (_, key: keyof RowActions) =>
      (...args: unknown[]) =>
        (ref.current[key] as (...a: unknown[]) => unknown)(...args),
  })
}

type RowProps = {
  m: Message
  grouped: boolean
  mentionsMe: boolean
  firstUnseen: boolean
  /** Came while the channel was open (ADR 0068). */
  arrived: boolean
  unseen: boolean
  threadRoot: boolean
  threadOpen: boolean
  saved: boolean
  /** When the user is to be reminded of it (ADR 0120). */
  reminder?: string
  editing: boolean
  isHidden: boolean
  /** Only to draw again when the day changes ("Today", "Yesterday"). */
  today: string
  currentUserId: string
  usernames: ReadonlyMap<string, { username: string; display_name: string }>
  wordFilter?: (text: string) => string | null
  /** Its actions are open as a list from the bottom (a held finger, ADR 0164). */
  sheet: boolean
  canPin: boolean
  canDeleteAny: boolean
  /** The author, or someone who may delete anyone's: the edit history (ADR 0122). */
  canSeeHistory: boolean
  canSave: boolean
  canForward: boolean
  canReport: boolean
  canOpenPerson: boolean
  hasThreads: boolean
  closed?: boolean
  actions: RowActions
}

/** What a menu opened from the sheet belongs to: its buttons are gone by then. */
const sheetAnchor = (button: HTMLElement, id: string, sheet: boolean) =>
  (sheet && document.querySelector<HTMLElement>(`#main li[data-message-id="${id}"]`)) || button

/**
 * What can be done with a message: a bar of icons while it is pointed at, or,
 * its finger held, a list from the bottom with the quick reactions on top.
 */
function MessageActions({
  sheet,
  onClose,
  onReact,
  mine,
  children,
}: {
  sheet: boolean
  onClose: () => void
  onReact: (emoji: string) => void
  mine: (emoji: string) => boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sheet) ref.current?.focus()
  }, [sheet])
  if (!sheet) return <div className="message-actions">{children}</div>
  return createPortal(
    <>
      <SheetBackdrop onClose={onClose} />
      <div
        ref={ref}
        className="message-sheet"
        role="dialog"
        aria-label={t('phone.messageOptions')}
        tabIndex={-1}
      >
        <ReactionChoices
          onPick={(emoji) => {
            onClose()
            if (!mine(emoji)) onReact(emoji)
          }}
        />
        <div className="message-sheet-items" onClick={onClose}>
          {children}
        </div>
      </div>
    </>,
    document.body,
  )
}

/** One message in the list; drawn again only when its own props change. */
const MessageRow = memo(function MessageRow({
  m,
  grouped,
  mentionsMe,
  firstUnseen,
  arrived,
  unseen,
  threadRoot,
  threadOpen,
  saved,
  reminder,
  editing,
  isHidden,
  currentUserId,
  usernames,
  wordFilter,
  sheet,
  canPin,
  canDeleteAny,
  canSeeHistory,
  canSave,
  canForward,
  canReport,
  canOpenPerson,
  hasThreads,
  closed,
  actions,
}: RowProps) {
  const { t } = useTranslation()
  const name = m.deleted
    ? t('communities.deletedMessage')
    : (m.webhook?.name ?? m.author?.display_name ?? t('communities.deletedUser'))
  return (
    <li
      data-message-id={m.id}
      data-new={firstUnseen ? t('communities.newMark') : undefined}
      tabIndex={-1}
      className={
        [
          !grouped && 'grouped-start',
          firstUnseen && 'first-unseen',
          arrived && 'arrived',
          unseen && 'unseen',
          mentionsMe && 'mentions-me',
          m.reply_to && 'has-reply',
          m.pinned && 'pinned',
          threadRoot && 'thread-root',
          m.deleted && 'deleted',
          editing && 'editing',
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
    >
      <div className="gutter">
        {grouped && m.pinned && <PinnedMark />}
        {grouped && saved && <SavedMark compact />}
        {grouped && reminder && <ReminderMark at={reminder} compact />}
        {grouped ? (
          <time dateTime={m.inserted_at}>{formatTime(m.inserted_at)}</time>
        ) : (
          <AuthorButton m={m} enabled={canOpenPerson} open={actions.openPerson} picture>
            {m.webhook ? (
              <Avatar
                id={m.webhook.id ?? m.webhook.name}
                name={name}
                size="large"
                avatar={m.webhook.id ? m.webhook.avatar : null}
                of="webhook"
              />
            ) : (
              <Avatar
                id={m.author?.id ?? 'deleted'}
                name={name}
                size="large"
                avatar={m.author?.avatar}
              />
            )}
          </AuthorButton>
        )}
      </div>
      <div className="body">
        {m.reply_to && <ReplyQuote reply={m.reply_to} onJump={actions.jumpTo} />}
        {!grouped && (
          <div className="message-head">
            <AuthorButton m={m} enabled={canOpenPerson} open={actions.openPerson}>
              <strong>{name}</strong>
            </AuthorButton>
            {m.webhook && !m.deleted && <WebhookTag />}
            <time dateTime={m.inserted_at}>{when(m.inserted_at)}</time>
            {m.pinned && <PinnedMark />}
            {saved && <SavedMark />}
            {reminder && <ReminderMark at={reminder} />}
          </div>
        )}
        {!m.deleted && (
          <MessageActions
            sheet={sheet}
            onClose={actions.closeSheet}
            onReact={(emoji) => actions.toggleReaction(m, emoji)}
            mine={(emoji) => !!m.reactions?.find((r) => r.emoji === emoji)?.me}
          >
            <button
              type="button"
              className="message-action"
              aria-label={t('communities.reply')}
              title={t('communities.reply')}
              onClick={() => actions.reply(m)}
            >
              <Icon name="reply" />
            </button>
            {hasThreads && (
              <button
                type="button"
                className="message-action"
                aria-label={m.thread ? t('communities.openThread') : t('communities.startAThread')}
                title={m.thread ? t('communities.openThread') : t('communities.startAThread')}
                onClick={() => actions.openThread(m)}
              >
                <Icon name="thread" />
              </button>
            )}
            {sheet && m.text && !m.locked && !isHidden && (
              <button
                type="button"
                className="message-action"
                aria-label={t('phone.copyText')}
                onClick={() => actions.copy(m)}
              >
                <Icon name="copy" />
              </button>
            )}
            {canPin && (
              <button
                type="button"
                className="message-action"
                aria-label={m.pinned ? t('communities.unpinMessage') : t('communities.pinMessage')}
                title={m.pinned ? t('communities.unpinMessage') : t('communities.pinMessage')}
                onClick={() => actions.togglePin(m)}
              >
                <Icon name="pin" />
              </button>
            )}
            <button
              type="button"
              className="message-action react-action"
              aria-label={t('communities.addReaction')}
              title={t('communities.addReaction')}
              aria-haspopup="dialog"
              onClick={(e) => actions.pickReaction(m.id, sheetAnchor(e.currentTarget, m.id, sheet))}
            >
              <Icon name="smile" />
            </button>
            {canSave && !m.locked && (
              <button
                type="button"
                className="message-action"
                aria-label={saved ? t('communities.removeFromSaved') : t('communities.saveMessage')}
                title={saved ? t('communities.removeFromSaved') : t('communities.saveMessage')}
                aria-pressed={saved}
                onClick={() => actions.toggleSaved(m, !saved)}
              >
                <Icon name="bookmark" />
              </button>
            )}
            {canSave && !m.locked && (
              <button
                type="button"
                className="message-action"
                aria-label={reminder ? t('reminders.changeReminder') : t('reminders.remindMe')}
                title={reminder ? t('reminders.changeReminder') : t('reminders.remindMe')}
                aria-haspopup="dialog"
                onClick={(e) => actions.remind(m.id, sheetAnchor(e.currentTarget, m.id, sheet))}
              >
                <Icon name="clock" />
              </button>
            )}
            {canForward && !m.locked && !m.poll && !m.sticker && (
              <button
                type="button"
                className="message-action"
                aria-label={t('communities.forwardMessage')}
                title={t('communities.forwardMessage')}
                aria-haspopup="dialog"
                onClick={() => actions.forward(m)}
              >
                <Icon name="forward" />
              </button>
            )}
            {m.author?.id === currentUserId &&
              !editing &&
              !m.poll &&
              !m.sticker &&
              (m.edits_left ?? 1) > 0 && (
                <button
                  type="button"
                  className="message-action"
                  aria-label={t('communities.editMessage')}
                  title={t('communities.editMessage')}
                  onClick={() => actions.startEdit(m.id)}
                >
                  <Icon name="edit" />
                </button>
              )}
            {canReport && m.author && m.author.id !== currentUserId && (
              <button
                type="button"
                className="message-action danger"
                aria-label={t('communities.reportMessage')}
                title={t('communities.reportMessage')}
                aria-haspopup="dialog"
                onClick={() => actions.report(m)}
              >
                <Icon name="flag" />
              </button>
            )}
            {(canDeleteAny || m.author?.id === currentUserId) && (
              <button
                type="button"
                className="message-action danger"
                aria-label={t('communities.deleteMessage')}
                title={t('communities.deleteMessage')}
                onClick={() => actions.remove(m)}
              >
                <Icon name="trash" />
              </button>
            )}
          </MessageActions>
        )}
        {wrapForwarded(
          m,
          <>
            {m.deleted ? (
              <p className="message-text deleted-text">
                {t('communities.thisMessageWasDeletedIts')}
              </p>
            ) : isHidden ? (
              /* The word filter (ADR 0053): hidden, and reported by
                 the app; the reader may still look. */
              <p className="message-text filtered">
                <Icon name="shield" /> {t('communities.hiddenByThisCommunityS')}{' '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => actions.showAnyway(m.id)}
                >
                  {t('communities.show')}
                </button>
              </p>
            ) : editing ? (
              <EditBox
                wordFilter={wordFilter}
                edit={actions.saveEdit}
                message={m}
                onDone={actions.editDone}
              />
            ) : m.locked ? (
              /* End-to-end encrypted with a key that has not reached this
             user yet (ADR 0030): a member's app shares it when online. */
              <p className="message-text locked">
                <Icon name="lock" /> {t('communities.waitingForThisCommunityS')}
              </p>
            ) : m.poll?.kind === 'lfg' ? (
              <GroupView
                message={{ ...m, poll: m.poll }}
                me={currentUserId}
                personOf={actions.personOf}
                canJoin={!closed}
                canEnd={canDeleteAny || m.author?.id === currentUserId}
                onJoin={(join) => actions.vote(m, join ? [0] : [])}
                onEnd={() => actions.finishPoll(m)}
              />
            ) : m.poll ? (
              <PollView
                message={{ ...m, poll: m.poll }}
                question={
                  <MessageText
                    text={m.text}
                    mentioned={(m.mentions ?? []).flatMap((id) => usernames.get(id) ?? [])}
                    onMention={canOpenPerson ? actions.openMention : undefined}
                    everyone={m.mention}
                  />
                }
                canEnd={canDeleteAny || m.author?.id === currentUserId}
                canVote={!closed}
                onVote={(choices) => actions.vote(m, choices)}
                onEnd={() => actions.finishPoll(m)}
                loadVoters={(option) => actions.pollVoters(m.id, option)}
              />
            ) : m.sticker ? (
              <MessageSticker id={m.sticker} />
            ) : m.text || m.edited_at ? (
              /* Formatted (ADR 0035), drawn as elements, never as HTML. */
              <MessageText
                text={m.text}
                mentioned={(m.mentions ?? []).flatMap((id) => usernames.get(id) ?? [])}
                onMention={canOpenPerson ? actions.openMention : undefined}
                everyone={m.mention}
              >
                {m.edited_at &&
                  (canSeeHistory && !m.deleted ? (
                    <>
                      {' '}
                      <button
                        type="button"
                        className="edited link-button"
                        title={t('editHistory.open')}
                        aria-haspopup="dialog"
                        onClick={(e) => actions.showHistory(m.id, e.currentTarget)}
                      >
                        {t('communities.edited')}
                      </button>
                    </>
                  ) : (
                    <span className="edited"> {t('communities.edited')}</span>
                  ))}
              </MessageText>
            ) : null}
            {m.embed && !m.deleted && !isHidden && <WebhookCard embed={m.embed} />}
            {m.link && !m.deleted && !isHidden && <LinkCard link={m.link} />}
            {(m.attachments?.length ?? 0) > 0 && !isHidden && (
              <Attachments files={m.attachments!} />
            )}
          </>,
        )}
        {(m.reactions?.length ?? 0) > 0 && (
          <div className="reactions" aria-label={t('communities.reactions')}>
            {m.reactions!.map((r) => (
              <ReactionButton
                key={r.emoji}
                reaction={r}
                load={() => actions.reactors(m.id, r.emoji)}
                onToggle={() => actions.toggleReaction(m, r.emoji)}
              />
            ))}
          </div>
        )}
        {hasThreads && m.thread && (
          <button
            type="button"
            className={threadOpen ? 'thread-summary open' : 'thread-summary'}
            onClick={() => actions.openThread(m)}
          >
            <Icon name="thread" />
            <strong>{repliesText(m.thread.replies)}</strong>
            <span className="muted">
              {t('communities.lastReply', { value: agoText(m.thread.last_at) })}
            </span>
            {m.thread.following && m.thread.unread > 0 && (
              <span className="thread-new">
                {t('communities.new', { unread: m.thread.unread })}
              </span>
            )}
          </button>
        )}
      </div>
    </li>
  )
})

/**
 * An author's name or picture as a button that opens their card (ADR 0069).
 * The picture is a second way for the pointer only: the name is the one in
 * the tab order.
 */
function AuthorButton({
  m,
  enabled,
  open,
  picture,
  children,
}: {
  m: Message
  enabled: boolean
  open: RowActions['openPerson']
  picture?: boolean
  children: ReactNode
}) {
  const author = m.author
  if (!enabled || !author || m.deleted) return <>{children}</>
  return (
    <button
      type="button"
      className={picture ? 'author-button picture' : 'author-button'}
      aria-haspopup="dialog"
      tabIndex={picture ? -1 : undefined}
      aria-hidden={picture || undefined}
      onClick={(e) => open(author, e.currentTarget)}
    >
      {children}
    </button>
  )
}
