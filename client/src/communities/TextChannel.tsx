// SPDX-License-Identifier: AGPL-3.0-only
import { useToday } from '../data/today'
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import type { Message } from '../api/messages'
import { fileProblem, MAX_FILES } from '../attachments/files'
import { ForwardDialog } from '../forward/ForwardDialog'
import { originOf, type MessageSource } from '../forward/origin'
import { useConnectionBack } from '../gateway/connection'
import type { CommunityLive } from '../gateway/useCommunityLive'
import { MediaButton } from '../media/MediaButton'
import { setMediaPlace } from '../media/mediaStore'
import { ReminderChoices } from '../reminders/ReminderChoices'
import { changeReminder, reminderAt, useRemindersVersion } from '../reminders/remindersStore'
import { isSaved, useSavedVersion } from '../saved/savedStore'
import { CallLine } from '../social/CallLine'
import { useBlocked } from '../social/friendsStore'
import type { CardPerson } from '../social/PersonCard'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { useLongPress } from '../ui/longPress'
import { isTouch, usePhone } from '../ui/phone'
import { Popover } from '../ui/Popover'
import { Skeleton } from '../ui/Skeleton'
import { toast } from '../ui/toasts'
import { MoreTools } from '../ui/MoreTools'
import { SavedButton } from '../saved/SavedButton'
import { ToolSheet } from '../ui/ToolSheet'
import { StreamSlot } from '../voice/StreamSlot'
import { Composer } from './channel/Composer'
import { filterText } from './channel/filterText'
import { CHANNEL_API, type MessageApi } from './channel/messageApi'
import { MessageRow } from './channel/MessageRow'
import { ReactionChoices } from './channel/Reactions'
import { messagesKey } from './keptMessages'
import { useHistory } from './channel/useHistory'
import { useJumps } from './channel/useJumps'
import { useLatestPage } from './channel/useLatestPage'
import { useLiveMessages } from './channel/useLiveMessages'
import { usePins } from './channel/usePins'
import { useReadersPlace } from './channel/useReadersPlace'
import { useReadPosition } from './channel/useReadPosition'
import { useRowActions } from './channel/useRowActions'
import { useThreadList, type ThreadsControl } from './channel/useThreadList'
import { draftKey, useDraft } from './drafts'
import { EditHistoryPopover } from './EditHistory'
import type { Mentionable } from './mentions'
import { merge } from './messageHistory'
import { keepTabStop, onMessageKey, setTabStop } from './messageKeys'
import { PinnedBar, PinsPanel } from './PinsPanel'
import { ThreadsPanel } from './ThreadsPanel'
import { dayLabel, dayOf, whenAhead } from './when'

/** Messages by the same person within this time are shown as one group. */
const GROUP_MS = 5 * 60 * 1000

type Props = {
  channel: { id: string; name: string }
  api?: MessageApi
  /** The heading and the composer's label; "#<channel name>" by default. */
  title?: string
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

/**
 * A place with messages: a channel, a conversation or a thread. What it does
 * is in `channel/` (ADR 0190), a file for each part; here they come together.
 * The hooks run in the order the list needs: first the history, then where the
 * reader is in it, then what loads and what happens live.
 */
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
  const phone = usePhone()
  // Saved messages (ADR 0043): marks follow the user's other devices.
  useSavedVersion()
  useRemindersVersion()
  const savedKind = source?.kind
  const { generation, subscribe } = live
  /** What went wrong last; shown over the composer. */
  const [message, setMessage] = useState<string>()

  // What is open over the channel: the message it is about and the button it
  // hangs on.
  const [forwarding, setForwarding] = useState<Message | null>(null)
  const [picking, setPicking] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  // "Remind me" open on a message (ADR 0120).
  const [reminding, setReminding] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  // A message's edit history, open (ADR 0122).
  const [historyOf, setHistoryOf] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  /** The message whose actions are open as a sheet. */
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  const [pinsAnchor, setPinsAnchor] = useState<HTMLElement | null>(null)
  const [threadsAnchor, setThreadsAnchor] = useState<HTMLElement | null>(null)

  // What is being written stays here when the user goes elsewhere (ADR 0158).
  const draft = useDraft(draftKey(channel.id, thread))
  const { replyTo, setReplyTo, files, setFiles } = draft
  const composer = useRef<HTMLTextAreaElement>(null)

  // A thread keeps its own messages (ADR 0114): sharing the channel's showed
  // the channel's above the thread, and the thread's in the channel.
  const keptKey = messagesKey(channel.id, thread)
  const loaded = useHistory(keptKey, !!focusId)
  const { history, historyNowRef, update } = loaded
  const messages = history?.messages
  const threadList = useThreadList(threads, followChange, update)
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

  const place = useReadersPlace({
    loaded,
    currentUserId,
    thread,
    replyTo,
    placeId: thread ? undefined : channel.id,
  })
  const { listRef } = place
  // A thread opened next to its channel takes the cursor, to answer at once
  // (ADR 0076); not when it opened to show one of its messages.
  useEffect(() => {
    if (thread && !focusId && !isTouch()) requestAnimationFrame(() => composer.current?.focus())
    // Once, as the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Back online after a drop the socket did not notice (ADR 0102): the
  // latest page is asked for again, as after a reconnect.
  const [backOnline, setBackOnline] = useState(0)
  useLatestPage({
    api,
    channelId: channel.id,
    thread,
    currentUserId,
    keptKey,
    communityId: source?.kind === 'channel' ? source.communityId : undefined,
    generation,
    backOnline,
    loaded,
    place,
    setThreadsUnread: threadList.setUnread,
    setMessage,
  })
  const pins = usePins(api, channel.id, generation, backOnline)
  // How one thread stands, as the server counts it (ADR 0215).
  const rereadThread = useCallback(
    (id: string) =>
      void api.list(channel.id, { around: id }).then(
        (page) => {
          const now = page.messages.find((m) => m.id === id)
          if (now) update((ms) => ms.map((m) => (m.id === id ? { ...m, thread: now.thread } : m)))
        },
        () => undefined,
      ),
    [api, channel.id, update],
  )
  useLiveMessages({
    subscribe,
    channelId: channel.id,
    thread,
    currentUserId,
    loaded,
    place,
    openThreadRef: threadList.openNowRef,
    threadsChanged: threadList.changed,
    rereadThread,
    pinsChanged: pins.changed,
  })
  useReadPosition({ api, channelId: channel.id, messages, place, onUnreadChange })
  const jumps = useJumps({ api, channelId: channel.id, focusId, loaded, place, setMessage })

  // The newest one, for the document's key listener.
  const markAllRead = useRef(jumps.markAllRead)
  useLayoutEffect(() => {
    markAllRead.current = jumps.markAllRead
  })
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
      if (e.key === 'Escape') return markAllRead.current()
      const printable = e.key?.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey
      if (printable && composer.current && !composer.current.disabled)
        // Focused now, the key's character lands in the box.
        composer.current.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [thread])
  // Back online (ADR 0101): "Could not connect" no longer holds.
  useConnectionBack(() => {
    const stale = [t('api.couldNotConnect'), t('communities.couldNotLoadMessages')]
    setMessage((m) => (m && stale.includes(m) ? undefined : m))
    setBackOnline((n) => n + 1)
  })

  function addFiles(list: FileList | File[]) {
    const added = [...list]
    const problem = added.map(fileProblem).find(Boolean)
    if (problem) return setMessage(problem)
    if (files.length + added.length > MAX_FILES)
      return setMessage(t('communities.aMessageCanCarryAt', { MAXFILES: MAX_FILES }))
    setMessage(undefined)
    setFiles((f) => [...f, ...added])
  }

  /** Starts a reply to `m` and puts the cursor in the composer. */
  function startReply(m: Message) {
    place.replyBarOpens()
    setReplyTo(m)
    requestAnimationFrame(() => composer.current?.focus())
  }

  /** Your own message always brings you to the end. */
  async function showSent(m: Message, slideIn = false) {
    if (historyNowRef.current?.hasNewer) return jumps.jumpToPresent()
    if (slideIn) place.liveIdsRef.current.add(m.id)
    place.goToEndWithNext()
    update((ms) => merge(ms, [m]))
  }

  // The user's own message being edited, if any.
  const [editingId, setEditingId] = useState<string>()
  function editLast() {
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
    if (last) setEditingId(last.id)
    return !!last
  }

  // Messages the word filter hid that the reader chose to see.
  const [shownAnyway, setShownAnyway] = useState<ReadonlySet<string>>(new Set())
  const hidden = (m: Message) =>
    !!wordFilter &&
    !m.deleted &&
    m.author?.id !== currentUserId &&
    !shownAnyway.has(m.id) &&
    !!wordFilter(filterText(m))
  const blocked = useBlocked()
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
  const unseenSet = new Set(place.unseenIds)
  // Changes with the day, so "Today" and "Yesterday" on the rows stay right.
  const today = useToday()

  const rowActions = useRowActions({
    api,
    currentUserId,
    savedKind,
    people,
    canMentionEveryone,
    onOpenPerson,
    list: listRef,
    update,
    pinsChanged: pins.changed,
    setMessage,
    editing: [editingId, setEditingId],
    fromChannel: {
      reply: startReply,
      openThread: (m) => threads?.onOpen(m),
      pickReaction: (id, anchor) => setPicking({ id, anchor }),
      remind: (id, anchor) => setReminding({ id, anchor }),
      showHistory: (id, anchor) => setHistoryOf({ id, anchor }),
      forward: setForwarding,
      report: (m) => onReport?.(m),
      showAnyway: (id) => setShownAnyway((s) => new Set(s).add(id)),
      jumpTo: (id) => void jumps.jumpTo(id),
      closeSheet: () => setSheetFor(null),
    },
  })
  // A finger held on a message opens what can be done with it (ADR 0164).
  const section = useRef<HTMLElement>(null)
  const held = useRef((el: HTMLElement) => {
    if (!el.classList.contains('deleted')) setSheetFor(el.dataset.messageId ?? null)
  })
  useLongPress(section, 'li[data-message-id]', held)

  // Moving through the messages with the keyboard (ADR 0086).
  const keysHintId = useId()
  useLayoutEffect(() => {
    if (listRef.current) keepTabStop(listRef.current)
  }, [messages, listRef])
  const onListKey = (e: KeyboardEvent<HTMLOListElement>) => {
    if (!listRef.current) return
    onMessageKey(e, listRef.current, {
      reply: (id) => {
        const m = messages?.find((x) => x.id === id)
        if (m && !m.deleted && !closed) rowActions.reply(m)
      },
      edit: (id) => {
        const m = messages?.find((x) => x.id === id)
        const mine = !!m && !m.deleted && m.author?.id === currentUserId && !m.poll && !m.sticker
        if (mine && !closed && (m.edits_left ?? 1) > 0) rowActions.startEdit(id)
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
          <span className="header-name" title={title}>
            {title}
          </span>
        </h1>
        <span className="topic">{subtitle}</span>
        {phone && headerAction}
        <ToolSheet label={t('phone.more')} news={threadList.unread > 0}>
          {!thread && (
            <MoreTools label={t('phone.more')} news={threadList.unread > 0}>
              {threads && (
                <button
                  type="button"
                  className="icon-button with-badge"
                  aria-label={
                    threadList.unread > 0
                      ? t('communities.threadsWithNewReplies', { threadsUnread: threadList.unread })
                      : t('communities.threads')
                  }
                  aria-haspopup="dialog"
                  aria-expanded={!!threadsAnchor}
                  title={t('communities.threads')}
                  onClick={(e) => {
                    if (threadsAnchor) return setThreadsAnchor(null)
                    setThreadsAnchor(e.currentTarget)
                    threadList.reload()
                  }}
                >
                  <Icon name="thread" />
                  {threadList.unread > 0 && <span className="icon-badge">{threadList.unread}</span>}
                </button>
              )}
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
              {api.files && <MediaButton />}
              <SavedButton />
            </MoreTools>
          )}
          {!phone && headerAction}
          {headerEnd}
        </ToolSheet>
      </header>
      {/* A watched screen under the header, the chat below (ADR 0103); not
          in a thread's panel beside the channel. */}
      {!thread && <StreamSlot place={channel.id} />}
      {notice}
      {Array.isArray(pins.pins) && pins.pins.length > 0 && (
        <PinnedBar pins={pins.pins} onJump={(id) => void jumps.jumpTo(id)} />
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
            ref={listRef}
            onScroll={place.onScroll}
            onKeyDown={onListKey}
            onFocus={(e) => {
              // The message last in use is where Tab and F6 come back to.
              const row = (e.target as HTMLElement).closest<HTMLElement>('li[data-message-id]')
              if (row && listRef.current) setTabStop(listRef.current, row)
            }}
          >
            {history?.hasMore ? (
              <li className="load-older">
                <button type="button" className="secondary" onClick={() => void jumps.loadOlder()}>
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
                m.id !== place.firstUnseenId &&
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
                    <li
                      className={
                        m.id === place.firstUnseenId ? 'day-divider with-new' : 'day-divider'
                      }
                    >
                      <span>{dayLabel(m.inserted_at)}</span>
                      {m.id === place.firstUnseenId && (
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
                      firstUnseen={m.id === place.firstUnseenId}
                      arrived={place.liveIdsRef.current.has(m.id)}
                      unseen={unseenSet.has(m.id)}
                      threadRoot={m.id === thread}
                      threadOpen={m.id === threadList.openId}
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
                      canEdit={!closed}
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
                <button type="button" className="secondary" onClick={() => void jumps.loadNewer()}>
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
              className={loaded.newerArrived ? 'new-messages' : 'new-messages secondary'}
              onClick={() => void jumps.jumpToPresent()}
            >
              {loaded.newerArrived
                ? t('communities.newMessagesJumpToPresent')
                : t('communities.jumpToPresent')}{' '}
              ↓
            </button>
          )}
          {!history?.hasNewer && place.unseenIds.length > 0 && place.unseenOut > 0 && (
            <button type="button" className="new-messages" onClick={place.jumpToFirstUnseen}>
              {place.moreAbove
                ? t('communities.newMessagesMore', { count: place.unseenIds.length })
                : t('communities.newMessages', { count: place.unseenIds.length })}{' '}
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
            threads={threadList.list}
            onOpen={(m) => {
              setThreadsAnchor(null)
              threads.onOpen(m)
            }}
            onAgain={threadList.reload}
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
            pins={pins.pins}
            canPin={canPin}
            onJump={(id) => {
              setPinsAnchor(null)
              void jumps.jumpTo(id)
            }}
            onUnpin={(m) => rowActions.togglePin({ ...m, pinned: true })}
            onAgain={pins.changed}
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
                rowActions.toggleReaction(m, emoji)
            }}
          />
        </Popover>
      )}
      {forwarding && source && (
        <ForwardDialog
          message={forwarding}
          origin={originOf(forwarding, channel.name, source)}
          currentUserId={currentUserId}
          onClose={() => setForwarding(null)}
        />
      )}
      <Composer
        api={api}
        channelId={channel.id}
        thread={thread}
        source={source}
        label={composerLabel ?? t('communities.message2', { composerName: title })}
        currentUserId={currentUserId}
        closed={closed}
        draft={draft}
        box={composer}
        addFiles={addFiles}
        people={people}
        canMentionEveryone={canMentionEveryone}
        onTyping={onTyping}
        wordFilter={wordFilter}
        slowMode={slowMode}
        message={message}
        setMessage={setMessage}
        showSent={showSent}
        markAllRead={jumps.markAllRead}
        editLast={editLast}
      />
    </section>
  )
}
