// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { CatchUp } from '../home/CatchUp'
import { EventsButton } from '../home/EventsButton'
import { startLastSeen } from '../home/lastSeen'
import { VerifyDialog } from '../keys/VerifyViews'
import { QuickSwitcher } from '../switcher/QuickSwitcher'
import { Toaster } from '../ui/Toaster'
import { DialogGuard, PartGuard } from '../ui/Guard'
import { LoadFailed } from '../ui/LoadFailed'
import { GameConsent } from '../games/GameViews'
import { RingCards } from '../voice/RingCards'
import { Skeleton } from '../ui/Skeleton'
import { useAppShortcuts } from '../shortcuts/useAppShortcuts'
import { skipToContent } from '../shortcuts/regions'
import { recordVisit } from '../switcher/recent'
import { isSwitcherKey, toggleSwitcher } from '../switcher/switcherStore'
import { NotificationPrompt } from '../notifications/NotificationPrompt'
import { isDesktop } from '../platform'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { openFavoriteGifs } from '../gifs/favorites'
import { SavedButton } from '../saved/SavedButton'
import { InboxButton } from '../inbox/InboxButton'
import { PairingDialog } from '../keys/IdentityViews'
import { setInboxOpen, useInboxOpen } from '../inbox/inboxStore'
import { keepMembersHidden, readMembersHidden } from './membersHidden'
import { narrow } from './narrow'
import { ToolSheet } from '../ui/ToolSheet'
import { usePhone } from '../ui/phone'
import { onNavigation } from '../router'
import { closeRightPanels } from './rightPanel'
import { goUp, rememberCommunity, viewOf } from './phoneView'
import { PhoneDock } from './PhoneDock'
import { YouPage } from './YouPage'
import {
  CommunityMain,
  CommunitySettingsDialog,
  CommunitySidebar,
  ConversationPage,
  CreateOrJoin,
  FriendsPage,
  HelpDialog,
  InboxPanel,
  InviteDialog,
  MediaPanel,
  MembersColumn,
  SavedPanel,
  SearchPanel,
  ShortcutsDialog,
} from '../parts'
import { setCreateJoinOpen, useCreateJoinOpen } from '../communities/createJoinStore'
import { setShortcutsOpen, useShortcutsOpen } from '../shortcuts/helpStore'
import { setHelpOpen, useHelpOpen } from '../help/helpStore'
import { setMediaOpen, useMediaPlace } from '../media/mediaStore'
import { setSavedOpen, useSavedOpen } from '../saved/savedStore'
import type { User } from '../api/accounts'
import { CommunityProvider } from '../communities/CommunityProvider'
import { InvitePage } from '../communities/InvitePage'
import { OwnershipOffers } from '../communities/OwnershipOffers'
import { TwoFactorRecoveryNotice } from '../accounts/TwoFactorRecoveryNotice'
import { ConnectionNotice } from './ConnectionNotice'
import { Link } from '../components/Link'
import { EmptyState } from '../ui/EmptyState'
import { closeDialog, useOpenDialog } from '../settings/settingsDialog'
import { MessagesPage } from '../social/MessagesPage'
import { Icon, type IconName } from '../ui/Icon'
import { SmallStage } from '../voice/SmallStage'
import { SearchBox } from '../search/SearchBox'
import { useSearch } from '../search/searchStore'
import { communitySource, conversationsSource } from '../search/sources'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'
import { HomeSidebar } from './HomeSidebar'
import { CommunityNav } from './CommunityNav'
import { UserPanel } from './UserPanel'
import { ColumnHandle } from './ColumnHandle'
import { VoicePanel } from './VoicePanel'

/**
 * The addresses that show Catch up or Friends. The sign-in pages and the old
 * settings addresses land here once signed in; anything else is not found.
 */
const HOME_PATHS = new Set([
  '/',
  '/friends',
  '/login',
  '/register',
  '/complete-signup',
  '/forgot-password',
  '/settings',
  '/account',
])
const COMMUNITY_PATH = /^\/c\/([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?$/
const CONVERSATION_PATH = /^\/messages\/([0-9a-f-]{36})$/
/**
 * Signed in (ADR 0016): the rail, a channel column (Home or a community), the
 * page, and a community's members. Narrow windows hide the members, then the
 * channel column, behind buttons.
 */
export function AppLayout({
  user,
  path,
  params,
}: {
  user: User
  path: string
  params: URLSearchParams
}) {
  const { t } = useTranslation()
  // One thing at a time on a phone (ADR 0164).
  const phone = usePhone()
  const view = phone ? viewOf(params) : undefined
  const [membersHidden, setMembersHidden] = useState(readMembersHidden)
  // This account's favorite GIFs on this device (ADR 0042).
  useEffect(() => void openFavoriteGifs(user.id), [user.id])
  // The quick switcher (ADR 0051): Ctrl+K anywhere, and the places visited.
  useEffect(() => recordVisit(user.id, path), [user.id, path])
  // How long the user was away, for Catch up (ADR 0056).
  useEffect(() => startLastSeen(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isSwitcherKey(e)) return
      e.preventDefault()
      toggleSwitcher()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // The other keyboard shortcuts (ADR 0054).
  useAppShortcuts(path)
  // Narrow windows: the drawer open on this page (moving to another closes it).
  const [drawer, setDrawer] = useState<{ which: 'side' | 'members'; path: string } | null>(null)
  // What lies over the page there goes when the user goes somewhere.
  useEffect(
    () =>
      phone
        ? onNavigation(() => {
            // The inbox is a tab there: its own page keeps it open.
            if (viewOf(new URLSearchParams(window.location.search)) !== 'inbox') closeRightPanels()
            setDrawer(null)
          })
        : undefined,
    [phone],
  )
  useEffect(() => {
    if (view === 'inbox') setInboxOpen(true)
  }, [view])
  const sideOpen = drawer?.which === 'side' && drawer.path === path
  const membersOpen = drawer?.which === 'members' && drawer.path === path
  const toggleDrawer = (which: 'side' | 'members') =>
    setDrawer((d) => (d?.which === which && d.path === path ? null : { which, path }))
  const dialog = useOpenDialog()
  const search = useSearch()
  // Saved messages (ADR 0043) take the same place; a search closes them.
  const savedOpen = useSavedOpen()
  // So does the inbox (ADR 0049).
  const inboxOpen = useInboxOpen()
  // And the media gallery (ADR 0162), while a channel or conversation is open.
  const mediaPlace = useMediaPlace()
  const searchRun = search?.run
  useEffect(() => {
    if (searchRun === undefined) return
    setSavedOpen(false)
    setInboxOpen(false)
    setMediaOpen(false)
  }, [searchRun])
  const focusId = params.get('m')
  // A thread's reply (ADR 0040): the thread to open it in.
  const focusThread = params.get('t')

  // Brought by the user, not by the page: then it slides in.
  const [membersCalled, setMembersCalled] = useState(false)
  function toggleMembers() {
    setMembersCalled(true)
    if (narrow()) return toggleDrawer('members')
    setMembersHidden((hidden) => {
      keepMembersHidden(!hidden)
      return !hidden
    })
  }

  const menuButton = phone ? (
    <button
      type="button"
      className="icon-button phone-back"
      aria-label={t('phone.back')}
      onClick={() => (membersOpen ? setDrawer(null) : goUp(path))}
    >
      <Icon name="back" />
    </button>
  ) : (
    <button
      type="button"
      className="icon-button only-narrow"
      aria-label={t('layout.channels')}
      aria-expanded={sideOpen}
      onClick={() => toggleDrawer('side')}
    >
      <Icon name="menu" />
    </button>
  )

  const community = COMMUNITY_PATH.exec(path)
  const conversation = CONVERSATION_PATH.exec(path)

  const openCommunity = community?.[1]
  useEffect(() => {
    if (openCommunity) rememberCommunity(openCommunity)
  }, [openCommunity])

  // Search results (ADR 0025) take the members column's place: a community's
  // inside it, the conversations' at home.
  const communityId = community?.[1]
  const communitySearch = useMemo(
    () => (communityId ? communitySource(communityId) : undefined),
    [communityId],
  )
  const conversationSearch = useMemo(
    () =>
      conversationsSource(
        (id) => {
          const c = conversationsNow()?.find((x) => x.id === id)
          if (!c) return t('layout.conversation')
          // Direct: "With Ayşe", so it does not read like the author's name.
          return c.kind === 'direct'
            ? t('layout.with', { value: conversationTitle(c, user.id) })
            : conversationTitle(c, user.id)
        },
        () => (conversationsNow() ?? []).map((c) => c.id),
      ),
    [user.id, t],
  )
  const searchSource =
    search?.scope.kind === 'community'
      ? search.scope.id === communityId && communitySearch
      : search && !community && conversationSearch
  const results =
    (search && searchSource && (
      <SearchPanel
        source={searchSource}
        query={search.query}
        run={search.run}
        tip={
          search.scope.kind === 'community'
            ? t('layout.wordsMatchTheStartOf')
            : t('layout.wordsMatchTheStartOf2')
        }
      />
    )) ||
    (savedOpen && <SavedPanel currentUserId={user.id} />) ||
    (inboxOpen && !phone && <InboxPanel currentUserId={user.id} />) ||
    (mediaPlace && <MediaPanel key={mediaPlace.id} place={mediaPlace} />)

  // `members`: the members column, or 'placeholder' for its empty place while
  // a community loads (the page does not jump when it appears).
  const layout = (side: ReactNode, main: ReactNode, members: boolean | 'placeholder') => (
    <div
      className={[
        'app-layout',
        results ? 'with-search' : (!members || membersHidden) && 'no-members',
        sideOpen && 'show-side',
        membersOpen && 'show-members',
        membersCalled && 'members-called',
        view === 'list' && 'phone-list',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Another of the user's devices asks to be confirmed (ADR 0050). */}
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          skipToContent(document.getElementById('main'))
        }}
      >
        {t('layout.skipToContent')}
      </a>
      <PairingDialog />
      <VerifyDialog />
      <QuickSwitcher currentUserId={user.id} />
      <OpenedFromAnywhere />
      <Toaster />
      <RingCards />
      <GameConsent />
      <aside className="sidebar" aria-label={t('layout.channels')}>
        <CommunityNav path={path} currentUserId={user.id} />
        <PartGuard resetKey={path}>{side}</PartGuard>
        {!phone && (
          <>
            <VoicePanel />
            <UserPanel user={user} />
            <ColumnHandle column="side" label={t('layout.channelListWidth')} />
          </>
        )}
      </aside>
      <main className="main" id="main" data-region="main">
        <ConnectionNotice />
        {/* A watched screen, away from the call's own page (ADR 0163). */}
        <SmallStage />
        {!isDesktop && <NotificationPrompt />}
        <TwoFactorRecoveryNotice />
        <PartGuard resetKey={path}>{main}</PartGuard>
      </main>
      <PartGuard resetKey={path}>
        {results ||
          (members &&
            (!membersHidden || membersOpen) &&
            (members === 'placeholder' ? (
              <MembersPlace />
            ) : (
              <MembersColumn instead={<MembersPlace />} />
            )))}
      </PartGuard>
      {phone && (
        <PhoneDock path={path} view={view} chat={!view && !!(community?.[2] || conversation)} />
      )}
    </div>
  )

  const home = <HomeSidebar path={path} currentUserId={user.id} />

  if (community) {
    return (
      <CommunityProvider
        key={community[1]}
        communityId={community[1]}
        channelId={community[2]}
        currentUserId={user.id}
        loading={layout(
          // The channel list's place is kept while loading, so the voice and
          // user panels stay at the bottom (they jumped to the top, Burak).
          <SidebarPlace />,
          <Skeleton kind="messages" />,
          'placeholder',
        )}
        failed={(again) =>
          layout(
            home,
            <Page title={t('ui.community')} icon="people" menuButton={menuButton}>
              <LoadFailed again={again} />
            </Page>,
            false,
          )
        }
        notFound={(left) =>
          layout(
            home,
            <Page
              title={left ? t('layout.noLongerIn', { name: left }) : t('layout.communityNotFound')}
              icon="people"
              menuButton={menuButton}
            >
              <EmptyState>
                <p>{left ? t('layout.youWereRemovedFrom') : t('layout.itDoesNotExistOr')}</p>
                <Link to="/">{t('layout.backHome')}</Link>
              </EmptyState>
            </Page>,
            false,
          )
        }
      >
        {layout(
          <CommunitySidebar instead={<SidebarPlace />} />,
          <CommunityMain
            instead={<Skeleton kind="messages" />}
            menuButton={menuButton}
            onToggleMembers={toggleMembers}
            focusId={focusId}
            focusThread={focusThread}
          />,
          true,
        )}
        {dialog?.kind === 'community' && dialog.communityId === community[1] && (
          <DialogGuard close={closeDialog}>
            <CommunitySettingsDialog section={dialog.section} />
          </DialogGuard>
        )}
        {dialog?.kind === 'invite' && dialog.communityId === community[1] && (
          <DialogGuard close={closeDialog}>
            <InviteDialog />
          </DialogGuard>
        )}
      </CommunityProvider>
    )
  }

  if (conversation)
    return layout(
      home,
      <ConversationPage
        key={conversation[1]}
        instead={<Skeleton kind="messages" />}
        id={conversation[1]}
        currentUserId={user.id}
        menuButton={menuButton}
        focusId={focusId}
      />,
      false,
    )

  // The same tools on every page of Home (ADR 0176).
  const homeTools = (
    <>
      <SavedButton />
      <SearchBox scope={{ kind: 'conversations' }} label={t('layout.searchYourConversations')} />
      <InboxButton />
    </>
  )
  const page =
    view === 'inbox' ? (
      <InboxPanel currentUserId={user.id} />
    ) : view === 'you' ? (
      <YouPage user={user} />
    ) : path === '/messages' ? (
      <Page
        title={t('layout.newGroup')}
        icon="people"
        menuButton={menuButton}
        headerEnd={homeTools}
      >
        <MessagesPage />
      </Page>
    ) : path === '/invite' ? (
      <Page title={t('layout.invite')} icon="invite" menuButton={menuButton}>
        <InvitePage token={params.get('token')} />
      </Page>
    ) : !HOME_PATHS.has(path) ? (
      // An address the app does not know (ADR 0077): said, not hidden.
      <Page title={t('layout.notFound')} icon="home" menuButton={menuButton}>
        <EmptyState>
          <p>{t('layout.nothingLivesAtThisAddress')}</p>
          <Link to="/">{t('layout.backHome')}</Link>
        </EmptyState>
      </Page>
    ) : path === '/friends' ? (
      <Page
        title={t('layout.friends')}
        icon="people"
        menuButton={menuButton}
        wide
        headerEnd={homeTools}
      >
        <FriendsPage
          instead={<Skeleton kind="people" />}
          username={user.username}
          currentUserId={user.id}
          who={params.get('with') ?? undefined}
        />
      </Page>
    ) : (
      <Page
        title={t('layout.catchUp')}
        icon="home"
        wide
        menuButton={menuButton}
        headerEnd={
          <>
            <SavedButton />
            <SearchBox
              scope={{ kind: 'conversations' }}
              label={t('layout.searchYourConversations')}
            />
            <EventsButton />
            <InboxButton />
          </>
        }
      >
        <CatchUp currentUserId={user.id} name={user.display_name} notices={<OwnershipOffers />} />
      </Page>
    )
  return layout(home, page, false)
}

/** The channel column's shape while it is on its way: nothing below it moves. */
function SidebarPlace() {
  return (
    <>
      <div className="side-header" />
      <div className="side-list" aria-busy="true" />
    </>
  )
}

function MembersPlace() {
  const { t } = useTranslation()
  return <aside className="members" aria-label={t('layout.members')} aria-busy="true" />
}

/** What a shortcut or a button anywhere opens; its code comes with the first opening. */
function OpenedFromAnywhere() {
  const createJoin = useCreateJoinOpen()
  const shortcuts = useShortcutsOpen()
  const help = useHelpOpen()
  return (
    <>
      {createJoin && (
        <DialogGuard close={() => setCreateJoinOpen(false)}>
          <CreateOrJoin />
        </DialogGuard>
      )}
      {shortcuts && (
        <DialogGuard close={() => setShortcutsOpen(false)}>
          <ShortcutsDialog />
        </DialogGuard>
      )}
      {help && (
        <DialogGuard close={() => setHelpOpen(false)}>
          <HelpDialog />
        </DialogGuard>
      )}
    </>
  )
}

/** A page in the middle column: a header and scrolling content. */
function Page({
  title,
  icon,
  menuButton,
  headerEnd,
  wide = false,
  children,
}: {
  title: string
  icon: IconName
  menuButton: ReactNode
  headerEnd?: ReactNode
  /** Room for a second column (Home, ADR 0047). */
  wide?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <>
      <header className="main-header">
        {menuButton}
        <h1>
          <Icon name={icon} />
          <span className="header-name" title={title}>
            {title}
          </span>
        </h1>
        {/* The tools stay together at the right, as in a channel (ADR 0197). */}
        <span className="topic" />
        {headerEnd && <ToolSheet label={t('phone.more')}>{headerEnd}</ToolSheet>}
      </header>
      <div className="main-scroll">
        <section aria-label={title} className={wide ? 'page wide' : 'page'}>
          {children}
        </section>
      </div>
    </>
  )
}
