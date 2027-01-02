// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { CommunityLobby } from './CommunityLobby'
import { useChannelShortcuts } from '../shortcuts/useChannelShortcuts'
import { useWordFilter } from '../automod/wordFilter'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { listThreads, type Message } from '../api/messages'
import { SearchBox } from '../search/SearchBox'
import { Icon } from '../ui/Icon'
import { communityVars } from '../ui/colors'
import { channelPlace, shownName } from './channelName'
import { useCommunity } from './communityContext'
import { OwnershipSection } from './OwnershipSection'
import { channelApi, openChannelMessages } from '../keys/sealedMessages'
import { TextChannel } from './TextChannel'
import type { ThreadsControl } from './channel/useThreadList'
import { ToolSheet } from '../ui/ToolSheet'
import { ThreadPanel } from './ThreadPanel'
import { ChannelStart } from './ChannelStart'
import { VoiceRoomScene } from './VoiceRoomScene'
import { MemberCard } from './MembersColumn'
import { PersonCard, type CardPerson } from '../social/PersonCard'
import { ModerationPopover } from './ModerationPopover'
import { useTimeoutNote } from './timeouts'
import { SavedButton } from '../saved/SavedButton'
import { InboxButton } from '../inbox/InboxButton'
import { closeRightPanels, useRightPanelOpen } from '../layout/rightPanel'
import type { MessageSource } from '../forward/origin'
import { ReportDialog, type ReportSubject } from '../reports/ReportDialog'
import { WelcomeDialog } from './WelcomeDialog'
import { channelIcon } from './channelIcon'

/**
 * The middle of a community (ADR 0016): what members should know about its
 * ownership, then the open channel's messages: a text channel, or a voice
 * channel's chat (ADR 0037).
 */
/** Communities whose welcome screen was closed in this session: not shown again on its own. */
const closedWelcomes = new Set<string>()

export function CommunityMain({
  menuButton,
  onToggleMembers,
  focusId,
  focusThread,
}: {
  /** Narrow windows: opens the channel column. */
  menuButton: ReactNode
  onToggleMembers: () => void
  /** A message to open (a search result, ADR 0025). */
  focusId?: string | null
  /** The thread `focusId` is in (ADR 0040). */
  focusThread?: string | null
}) {
  const { t } = useTranslation()
  const view = useCommunity()
  useChannelShortcuts(view)
  // Automatic moderation (ADR 0053): moderators are not held to slow mode;
  // the word filter applies to everyone.
  const filter = useWordFilter(view.community.id)
  const wordFilter = filter.words?.length ? filter.match : undefined
  const channel = view.channels.find((c) => c.id === view.openChannelId)
  const channelId = channel?.id
  // The thread open next to the channel (ADR 0040), and a reply to show in it.
  const [open, setOpen] = useState<{
    channelId: string
    rootId: string
    first?: Message
    focusId?: string
  } | null>(null)
  // A person's card (ADR 0069), opened from a message.
  const [card, setCard] = useState<{ person: CardPerson; anchor: HTMLElement } | null>(null)
  const openPerson = useCallback(
    (person: CardPerson, anchor: HTMLElement) =>
      setCard((open) => (open?.anchor === anchor ? null : { person, anchor })),
    [],
  )
  const [followChange, setFollowChange] = useState<{ id: string; following: boolean }>()
  const thread = open && open.channelId === channelId ? open : null
  // A search result or a notification in a thread opens the thread.
  const asked = focusThread && channelId ? `${channelId}/${focusThread}/${focusId}` : null
  const [answered, setAnswered] = useState<string | null>(null)
  if (asked && channelId && focusThread && asked !== answered) {
    setAnswered(asked)
    setOpen({ channelId, rootId: focusThread, focusId: focusId ?? undefined })
  }
  // Taken out of the address: the same link may open it again.
  if (!asked && answered) setAnswered(null)
  // One panel on the right (ADR 0092): a thread opening closes search, Saved
  // and the inbox; while one of them shows, the thread waits hidden.
  useEffect(() => {
    if (asked) closeRightPanels()
  }, [asked])
  const rightPanel = useRightPanelOpen(view.community.id)
  // Timed out (ADR 0034): reading only until it ends.
  const timedOut = useTimeoutNote(view.members.find((m) => m.user_id === view.currentUserId))
  // The welcome screen (ADR 0125): shown once on arriving; with rules not
  // yet accepted, the composer says so and opens it again.
  const { community } = view
  const rulesPending = community.onboarded === false && (community.rules?.length ?? 0) > 0
  const welcomeDue = community.onboarded === false && (rulesPending || !!community.welcome)
  const [welcomeAsked, setWelcomeAsked] = useState<string>()
  const [welcomeClosed, setWelcomeClosed] = useState<string>()
  const showWelcome =
    welcomeAsked === community.id ||
    (welcomeDue && welcomeClosed !== community.id && !closedWelcomes.has(community.id))
  const closeWelcome = () => {
    closedWelcomes.add(community.id)
    setWelcomeClosed(community.id)
    setWelcomeAsked(undefined)
  }
  const closed =
    timedOut ??
    (rulesPending ? (
      <>
        {t('welcome.acceptToWrite')}{' '}
        <button type="button" className="link-button" onClick={() => setWelcomeAsked(community.id)}>
          {t('welcome.readTheRules')}
        </button>
      </>
    ) : undefined)
  // An announcement channel (ADR 0131): members read, react and vote.
  const readOnly =
    channel?.announcement && !view.canModerate ? t('communities.onlyModeratorsPostHere') : undefined
  const close = useCallback(() => setOpen(null), [])
  // Reporting a message to the moderators (ADR 0053).
  const [reporting, setReporting] = useState<ReportSubject | null>(null)
  const report = (m: Message) =>
    m.author && setReporting({ kind: 'message', messageId: m.id, author: m.author.display_name })
  const communityId = view.community.id
  // Where the channel's messages are, to save and forward them (ADR 0043).
  const source: MessageSource | undefined = channel && {
    kind: 'channel',
    communityId,
    communityName: view.community.name,
    channelKind: channel.kind,
  }
  const threads: ThreadsControl | undefined = channelId
    ? {
        openId: thread?.rootId,
        onOpen: (root) => {
          closeRightPanels()
          setOpen({ channelId, rootId: root.id, first: root })
        },
        list: () => threadsOf(communityId, channelId),
      }
    : undefined

  // The page's tools, in a channel and in the lobby alike.
  const tools = (
    <>
      <SearchBox
        scope={{ kind: 'community', id: view.community.id }}
        label={t('communities.search', { name: view.community.name })}
      />
      <InboxButton />
      {/* Last, beside the column it opens (ADR 0179). */}
      <button
        type="button"
        className="icon-button"
        aria-label={t('communities.showOrHideMembers')}
        title={t('communities.members')}
        onClick={onToggleMembers}
      >
        <Icon name="people" />
      </button>
    </>
  )

  return (
    <>
      <OwnershipSection
        part="notices"
        community={view.community}
        myRole={view.myRole}
        currentUserId={view.currentUserId}
        members={view.members}
        refreshKey={view.ownershipKey}
        onBecameOwner={view.reload}
      />
      {reporting && (
        <ReportDialog
          communityId={view.community.id}
          communityName={view.community.name}
          subject={reporting}
          onClose={() => setReporting(null)}
        />
      )}
      {card && <CardFor {...card} onClose={() => setCard(null)} />}
      {showWelcome && welcomeDue && <WelcomeDialog onClose={closeWelcome} />}
      {channel ? (
        <div
          className="channel-split"
          // The community's colours mark its channels (ADR 0093).
          style={communityVars(view.community.id, view.community.color)}
        >
          <TextChannel
            key={channel.id}
            channel={channel}
            api={channelApi(view.community.id, channel.id)}
            title={channel.name}
            // A voice channel's chat (ADR 0037): its speaker, not a hash.
            composerLabel={
              channel.kind === 'voice'
                ? t('communities.messageVoiceChat', { name: shownName(channel.name) })
                : t('communities.message2', { composerName: channelPlace(channel.name) })
            }
            icon={<Icon name={channelIcon(channel)} />}
            headerStart={menuButton}
            headerEnd={tools}
            // A reply in a thread: the channel shows the thread's first message.
            focusId={focusThread ?? focusId}
            threads={threads}
            followChange={followChange}
            source={source}
            currentUserId={view.currentUserId}
            canDeleteAny={view.canModerate}
            live={view.live}
            onUnreadChange={view.reportUnread}
            people={view.people}
            canPin={view.canModerate}
            onTyping={() => view.live.typing(channel.id)}
            canMentionEveryone={view.canModerate}
            closed={closed}
            readOnly={readOnly}
            onReport={report}
            onOpenPerson={openPerson}
            // A voice channel's page (ADR 0071): its room above its chat.
            notice={channel.kind === 'voice' ? <VoiceRoomScene channel={channel} /> : undefined}
            intro={<ChannelStart channel={channel} />}
            slowMode={view.canModerate ? 0 : (channel.slow_mode ?? 0)}
            wordFilter={wordFilter}
          />
          {thread && !rightPanel && (
            <ThreadPanel
              key={thread.rootId}
              communityId={view.community.id}
              channel={channel}
              source={source}
              rootId={thread.rootId}
              first={thread.first}
              focusId={thread.focusId}
              currentUserId={view.currentUserId}
              canDeleteAny={view.canModerate}
              live={view.live}
              people={view.people}
              canMentionEveryone={view.canModerate}
              closed={closed}
              readOnly={readOnly}
              onClose={close}
              onFollowChange={(following) => setFollowChange({ id: thread.rootId, following })}
              onReport={report}
              onOpenPerson={openPerson}
              slowMode={view.canModerate ? 0 : (channel.slow_mode ?? 0)}
              wordFilter={wordFilter}
            />
          )}
        </div>
      ) : (
        <CommunityLobby
          key={community.id}
          header={
            <header className="main-header">
              {menuButton}
              <h1>
                <Icon name="home" />
                {t('communities.lobby')}
              </h1>
              <span className="topic" />
              <ToolSheet label={t('phone.more')}>
                <SavedButton />
                {tools}
              </ToolSheet>
            </header>
          }
        />
      )}
    </>
  )
}

/** A channel's threads, opened (ADR 0040). */
const threadsOf = async (communityId: string, channelId: string) =>
  openChannelMessages(communityId, await listThreads(channelId))

/** A member's card, or a person's if they are no longer a member (ADR 0069). */
function CardFor({
  person,
  anchor,
  onClose,
}: {
  person: CardPerson
  anchor: HTMLElement
  onClose: () => void
}) {
  const view = useCommunity()
  const [banning, setBanning] = useState(false)
  const member = view.members.find((m) => m.user_id === person.id)
  if (member) return <MemberCard member={member} anchor={anchor} side="below" onClose={onClose} />
  if (banning)
    return (
      <ModerationPopover
        kind="ban"
        communityId={view.community.id}
        member={{ user_id: person.id, display_name: person.display_name }}
        anchor={anchor}
        side="below"
        onClose={onClose}
      />
    )
  return (
    <PersonCard
      person={person}
      anchor={anchor}
      currentUserId={view.currentUserId}
      // Leaving first is no way round a ban (ADR 0213).
      onBan={view.canModerate && view.membersReady ? () => setBanning(true) : undefined}
      onClose={onClose}
    />
  )
}
