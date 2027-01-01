// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { SwitcherButton } from '../switcher/SwitcherButton'
import {
  channelLevel,
  communityLevel,
  levelIcon,
  levelNote,
  settingOf,
  useLevels,
} from '../notifications/levels'
import { NotificationMenu } from '../notifications/NotificationMenu'
import { useEffect, useRef, useState } from 'react'
import { useListKeys } from '../ui/listKeys'
import { useScrollEdges } from '../ui/scrollEdges'
import { deleteCommunity, disconnectVoice, leaveCommunity, type Channel } from '../api/communities'
import { ApiError } from '../api/http'
import { requestChannelJoin } from '../api/voice'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { openCommunitySettings, openInvite } from '../settings/settingsDialog'
import { Avatar } from '../ui/Avatar'
import { communityVars } from '../ui/colors'
import { DraftMark, RowName } from '../layout/RowName'
import { useDraftPlaces } from './drafts'
import { Icon } from '../ui/Icon'
import { useOpenReports } from '../reports/reportCount'
import { useLongPress } from '../ui/longPress'
import { Popover } from '../ui/Popover'
import { useCallState } from '../voice/callState'
import { channelOf } from '../voice/call'
import { usePeopleAudio } from '../voice/peopleAudio'
import { readyNames, readyPeople } from '../voice/ready'
import { useBlocked } from '../social/friendsStore'
import { watchScreen } from '../voice/screenShare'
import { PersonAudioCard } from '../voice/PersonAudioCard'
import { VoiceStateIcons } from '../voice/VoiceStateIcons'
import { toast } from '../ui/toasts'
import type { OnlineMember } from '../gateway/types'
import { channelIcon } from './channelIcon'
import { channelPlace } from './channelName'
import { useCommunity } from './communityContext'
import { groups, toggleCategory, useCollapsedCategories } from './channelLayout'
import { refreshCommunities } from './communityList'
import { EventsEntry } from './events/EventsEntry'
import { readyWhenNear } from './readyChannels'
import { outranks } from './roles'
import { useJoinVoice } from './useJoinVoice'
import { confirmAction } from '../ui/confirm'

/**
 * A community's channel column (ADR 0016): its name with a menu, then its
 * channels by category (ADR 0036): text channels with unread counts, voice
 * channels with the people in them and a button to their chat (ADR 0037).
 * Clicking a voice channel joins it; a category's name collapses it.
 */
export function CommunitySidebar({
  join = requestChannelJoin,
}: {
  join?: typeof requestChannelJoin
}) {
  const { t } = useTranslation()
  const view = useCommunity()
  const sideList = useRef<HTMLElement>(null)
  // Touched, a channel's bell has no pointer to show it: held instead (ADR 0164).
  const held = useRef((row: HTMLElement) =>
    row.querySelector<HTMLElement>('.channel-bell')?.click(),
  )
  useLongPress(sideList, '.channel-entry, .voice-line', held)
  useScrollEdges(sideList)
  // One stop for Tab, arrows inside (ADR 0090).
  useListKeys(sideList)
  const {
    community,
    categories,
    channels,
    live,
    currentUserId,
    canModerate,
    myRole,
    members,
    unread,
    mentions,
    openChannelId,
  } = view
  useLevels()
  // Reports waiting for the moderators (ADR 0053), next to the name.
  const waitingReports = useOpenReports(community.id, canModerate)
  const [bell, setBell] = useState<{ channel: Channel; anchor: HTMLElement } | null>(null)
  const { call, joining, message, joinChannel } = useJoinVoice(community, join)
  // Once the user is in a voice channel's list, the list scrolls to show
  // that channel and the people in it: in a short window the voice panel
  // takes room below and they could be out of sight (ADR 0140).
  const callChannelId = channelOf(call)?.id
  const listed =
    callChannelId !== undefined &&
    live.online.some((m) => m.id === currentUserId && m.voice_channel_id === callChannelId)
  useEffect(() => {
    if (!listed) return
    sideList.current
      ?.querySelector('.voice-entry.current')
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [listed, callChannelId])
  // Someone joining later makes the list longer at the foot (ADR 0143): it
  // follows them, but only while the user still has the channel in sight,
  // so reading other channels is not pulled away.
  // Who would talk now (ADR 0178), without the people the user blocked.
  useBlocked()
  const ready = readyPeople(live.online, currentUserId)
  const inCallHere = live.online.filter(
    (m) => callChannelId !== undefined && m.voice_channel_id === callChannelId,
  ).length
  useEffect(() => {
    if (!listed) return
    const list = sideList.current
    const entry = list?.querySelector('.voice-entry.current')
    if (!list || !entry) return
    const top = entry.getBoundingClientRect().top
    const view = list.getBoundingClientRect()
    if (top < view.top || top > view.bottom) return
    entry.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    // Only the count matters here; joining is the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inCallHere])
  const { speaking } = useCallState()
  // Someone's volume card (ADR 0024), opened from their line in a voice channel.
  const [audioFor, setAudioFor] = useState<{ person: OnlineMember; anchor: HTMLElement } | null>(
    null,
  )
  const peopleAudio = usePeopleAudio()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)

  const collapsed = useCollapsedCategories()
  // Written and not sent (ADR 0158); the open channel's own box shows it.
  const drafts = useDraftPlaces()
  const drafted = (id: string) => id !== openChannelId && drafts.has(id)
  // Only someone below the user's role can be disconnected (ADR 0012), so a
  // moderator sees no button on the owner's or another moderator's line
  // (ADR 0079). While the roles load, no one has one.
  const mayDisconnect = (userId: string) => {
    if (!canModerate || userId === currentUserId) return false
    const role = members.find((x) => x.user_id === userId)?.role
    return role !== undefined && outranks(myRole, role)
  }

  const textRow = (c: Extract<Channel, { kind: 'text' }>) => {
    const count = unread[c.id] ?? 0
    const mentioned = mentions[c.id] ?? 0
    const level = channelLevel(community.id, c.id)
    const muted = level === 'none'
    // A level of its own stays in sight, its note on the bell (ADR 0115).
    const own = settingOf('channel', c.id)
    return (
      <li key={c.id} className={own ? 'channel-entry has-level' : 'channel-entry'} data-keys-row>
        <Link
          to={`/c/${community.id}/${c.id}`}
          className={['side-item', count > 0 && !muted && 'unread', muted && 'muted']
            .filter(Boolean)
            .join(' ')}
          aria-current={c.id === openChannelId ? 'page' : undefined}
          {...readyWhenNear(community.id, c.id)}
        >
          <Icon name={channelIcon(c)} />
          <RowName
            name={c.name}
            label={
              `#${c.name}` +
              (c.announcement ? t('communities.announcementsLabel') : '') +
              (mentioned > 0 ? t('communities.mentionsLabel', { count: mentioned }) : '') +
              (count > 0 ? t('communities.unreadLabel', { count }) : '') +
              (muted ? t('communities.muted') : '') +
              (drafted(c.id) ? t('layout.draftLabel') : '')
            }
          />
          {drafted(c.id) && <DraftMark />}
          {mentioned > 0 ? (
            <span className="unread-count mention-count" aria-hidden="true">
              {mentioned >= 100 ? '99+' : mentioned}
            </span>
          ) : (
            count > 0 &&
            !muted && (
              <span className="unread-count" aria-hidden="true">
                {count >= 100 ? '99+' : count}
              </span>
            )
          )}
        </Link>
        <button
          type="button"
          className="icon-button channel-bell"
          aria-label={
            t('communities.notificationsFor', { name: c.name }) + (own ? `, ${levelNote(own)}` : '')
          }
          aria-haspopup="dialog"
          title={own ? levelNote(own) : t('communities.notificationsAndPinning')}
          onClick={(e) => setBell({ channel: c, anchor: e.currentTarget })}
        >
          <Icon name={levelIcon(level)} />
        </button>
      </li>
    )
  }

  const voiceRow = (c: Extract<Channel, { kind: 'voice' }>) => {
    const inside = live.online.filter((m) => m.voice_channel_id === c.id)
    const current = channelOf(call)?.id === c.id
    const count = unread[c.id] ?? 0
    const mentioned = mentions[c.id] ?? 0
    const level = channelLevel(community.id, c.id)
    const muted = level === 'none'
    const shownCount = mentioned > 0 ? mentioned : muted ? 0 : count
    const own = settingOf('channel', c.id)
    return (
      <li key={c.id} className={current ? 'voice-entry current' : 'voice-entry'}>
        <div className={own ? 'voice-line has-level' : 'voice-line'} data-keys-row>
          <button
            type="button"
            // In the call: green and "Connected", not the grey of the open
            // text channel, so the two never look both selected.
            className={current ? 'side-item joined' : 'side-item'}
            // The name holds the row's visible text too (WCAG 2.5.3, ADR 0059).
            aria-label={
              joining === c.id
                ? t('communities.joining2', { name: c.name })
                : current
                  ? t('communities.connectedOpenTheRoom', { name: c.name })
                  : t('communities.join3', {
                      name: c.name,
                      length: inside.length,
                      capacity: c.capacity,
                    })
            }
            disabled={joining !== undefined}
            // In the call already: the room opens (ADR 0082).
            onClick={() => (current ? navigate(`/c/${community.id}/${c.id}`) : void joinChannel(c))}
          >
            <Icon name="speaker" />
            <span className="name">{c.name}</span>{' '}
            <span className="capacity">
              {joining === c.id
                ? t('communities.joining')
                : current
                  ? t('communities.connected')
                  : `${inside.length}/${c.capacity}`}
            </span>
          </button>
          <button
            type="button"
            className="icon-button channel-bell"
            aria-label={
              t('communities.notificationsForChat', { name: c.name }) +
              (own ? `, ${levelNote(own)}` : '')
            }
            aria-haspopup="dialog"
            title={own ? levelNote(own) : t('communities.notificationsAndPinning')}
            onClick={(e) => setBell({ channel: c, anchor: e.currentTarget })}
          >
            <Icon name={levelIcon(level)} />
          </button>
          {/* Its page (ADR 0037, 0071): the room and its chat, joined or not. */}
          <Link
            to={`/c/${community.id}/${c.id}`}
            className={['icon-button', 'voice-chat', count > 0 && !muted && 'unread']
              .filter(Boolean)
              .join(' ')}
            aria-current={c.id === openChannelId ? 'page' : undefined}
            {...readyWhenNear(community.id, c.id)}
            aria-label={
              t('communities.chat', { name: c.name }) +
              (mentioned > 0 ? t('communities.mentionsLabel', { count: mentioned }) : '') +
              (count > 0 ? t('communities.unreadLabel', { count }) : '') +
              (muted ? t('communities.muted') : '') +
              (drafted(c.id) ? t('layout.draftLabel') : '')
            }
            title={t('communities.roomAndChat')}
          >
            <Icon name={drafted(c.id) ? 'edit' : 'chat'} />
            {shownCount > 0 && (
              <span
                className={mentioned > 0 ? 'unread-count mention-count' : 'unread-count'}
                aria-hidden="true"
              >
                {shownCount >= 100 ? '99+' : shownCount}
              </span>
            )}
          </Link>
        </div>
        {inside.length > 0 && (
          <ul className="voice-people" aria-label={t('communities.in', { name: c.name })}>
            {inside.map((m) => (
              <li
                key={m.id}
                className={speaking.includes(m.id) ? 'speaking' : undefined}
                data-keys-row
              >
                <VoicePerson
                  person={m}
                  me={m.id === currentUserId}
                  speaking={speaking.includes(m.id)}
                  mutedForMe={!!peopleAudio[m.id]?.muted}
                  onOpen={(anchor) =>
                    setAudioFor(audioFor?.person.id === m.id ? null : { person: m, anchor })
                  }
                />
                {m.screen_sharing &&
                  (current && m.id !== currentUserId ? (
                    <button
                      type="button"
                      className="live-pill"
                      aria-label={t('communities.watchSScreen', { displayName: m.display_name })}
                      title={t('communities.watch')}
                      onClick={() => watchScreen(m.id)}
                    >
                      {t('communities.live2')}
                    </button>
                  ) : m.id === currentUserId ? (
                    <span className="live-pill" title={t('communities.youAreSharingYourScreen')}>
                      {t('communities.live2')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="live-pill"
                      aria-label={t('communities.joinAndWatchSScreen', {
                        name: c.name,
                        displayName: m.display_name,
                      })}
                      title={t('communities.joinAndWatch')}
                      disabled={joining !== undefined}
                      onClick={() => void joinChannel(c).then((ok) => ok && watchScreen(m.id))}
                    >
                      {t('communities.live2')}
                    </button>
                  ))}
                {mayDisconnect(m.id) && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t('communities.disconnect', { displayName: m.display_name })}
                    title={t('communities.disconnectFromVoice')}
                    onClick={() =>
                      void disconnectVoice(community.id, m.id).catch((e) =>
                        // A note over the page, not a line under the channels (ADR 0079).
                        toast(
                          e instanceof ApiError && e.status === 403
                            ? t('communities.youCanTDisconnect', { displayName: m.display_name })
                            : t('communities.couldNotDisconnect', { displayName: m.display_name }),
                          'error',
                        ),
                      )
                    }
                  >
                    <Icon name="close" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </li>
    )
  }

  return (
    <>
      {/* A stripe in the community's two colours under its name (ADR 0072). */}
      <div
        className="side-header community-header"
        style={communityVars(community.id, community.color)}
      >
        <button
          type="button"
          className="community-name"
          aria-haspopup="menu"
          aria-expanded={!!menuAnchor}
          onClick={(e) => setMenuAnchor(menuAnchor ? null : e.currentTarget)}
        >
          <span title={community.name}>{community.name}</span>
          {waitingReports > 0 && (
            <span
              className="report-badge"
              title={t('communities.reportsWaiting', { count: waitingReports })}
            >
              {waitingReports > 9 ? '9+' : waitingReports}
              <span className="visually-hidden"> {t('communities.reportsWaitingHidden')}</span>
            </span>
          )}
          <Icon name="chevron" />
        </button>
        <SwitcherButton compact />
      </div>
      {menuAnchor && <CommunityMenu anchor={menuAnchor} onClose={() => setMenuAnchor(null)} />}

      <nav
        ref={sideList}
        className="side-list"
        aria-label={t('communities.channels', { name: community.name })}
        data-region="side"
      >
        {/* The lobby (ADR 0055): the community at a glance. */}
        <Link
          to={`/c/${community.id}`}
          className="side-item lobby-entry"
          aria-current={openChannelId ? undefined : 'page'}
        >
          <Icon name="home" />
          <span className="name">{t('communities.lobby')}</span>
          {/* Who would talk now (ADR 0178), seen from any channel. */}
          {ready.length > 0 && (
            <span
              className="lobby-ready-count"
              title={t('ready.upForATalk', { names: readyNames(ready), count: ready.length })}
            >
              <span aria-hidden="true">{ready.length}</span>
              <span className="visually-hidden">
                {t('ready.upForATalk', { names: readyNames(ready), count: ready.length })}
              </span>
            </span>
          )}
        </Link>
        <EventsEntry onJoin={(c) => void joinChannel(c)} />
        {groups(categories, channels).map(({ category, channels: inGroup }) => {
          if (!category && inGroup.length === 0) return null
          const label = category?.name ?? t('communities.channels2')
          const closed = !!category && collapsed.has(category.id)
          // A collapsed category still shows what needs the user: unread or
          // mentioning channels, the open one, and voice channels in use.
          const shown = closed
            ? inGroup.filter(
                (c) =>
                  c.id === openChannelId ||
                  drafts.has(c.id) ||
                  (mentions[c.id] ?? 0) > 0 ||
                  ((unread[c.id] ?? 0) > 0 && channelLevel(community.id, c.id) !== 'none') ||
                  (c.kind === 'voice' &&
                    (channelOf(call)?.id === c.id ||
                      live.online.some((m) => m.voice_channel_id === c.id))),
              )
            : inGroup
          return (
            <section key={category?.id ?? 'loose'} className="channel-group">
              {category && (
                <button
                  type="button"
                  className="section-title as-typed category-toggle"
                  aria-expanded={!closed}
                  onClick={() => toggleCategory(category.id)}
                >
                  <Icon name="chevron" />
                  {category.name}
                </button>
              )}
              <ul className="plain-list" aria-label={label}>
                {shown.map((c) => (c.kind === 'text' ? textRow(c) : voiceRow(c)))}
              </ul>
            </section>
          )
        })}
        <FormMessage reserve={false} text={message} />
      </nav>
      {audioFor && (
        <Popover
          anchor={audioFor.anchor}
          label={t('communities.sVolume', { displayName: audioFor.person.display_name })}
          className="person-audio-popover"
          onClose={() => setAudioFor(null)}
        >
          <PersonAudioCard person={audioFor.person} />
        </Popover>
      )}
      {bell && (
        <NotificationMenu
          type="channel"
          id={bell.channel.id}
          name={channelPlace(bell.channel.name, bell.channel.kind)}
          defaultLabel={t(`communities.level_${communityLevel(community.id)}`)}
          anchor={bell.anchor}
          onClose={() => setBell(null)}
        />
      )}
    </>
  )
}

/** The community name's menu: invite, settings, leave or delete. */
function CommunityMenu({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const { t } = useTranslation()
  const { community, isOwner, canModerate } = useCommunity()
  const [error, setError] = useState<string>()
  const [notifications, setNotifications] = useState(false)
  const waiting = useOpenReports(community.id, canModerate)

  if (notifications)
    return (
      <NotificationMenu
        type="community"
        id={community.id}
        name={community.name}
        anchor={anchor}
        onClose={onClose}
      />
    )

  async function leaveOrDelete() {
    const sure = await confirmAction(
      isOwner
        ? t('communities.deleteForEveryoneThisCannot', { name: community.name })
        : t('communities.leaveYouWillNeedA', { name: community.name }),
      isOwner ? t('communities.deleteCommunity') : t('communities.leaveCommunity'),
    )
    if (!sure) return
    try {
      await (isOwner ? deleteCommunity(community.id) : leaveCommunity(community.id))
      onClose()
      await refreshCommunities()
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('communities.somethingWentWrong'))
    }
  }

  const open = (section?: string, first?: string) => {
    onClose()
    openCommunitySettings(community.id, section, first)
  }

  return (
    <Popover
      anchor={anchor}
      label={t('communities.menu', { name: community.name })}
      onClose={onClose}
      className="menu"
    >
      {canModerate && (
        <button
          type="button"
          onClick={() => {
            onClose()
            openInvite(community.id)
          }}
        >
          <Icon name="invite" /> {t('communities.invitePeople')}
        </button>
      )}
      {canModerate && (
        <button type="button" onClick={() => open(undefined, isOwner ? 'overview' : 'members')}>
          <Icon name="gear" /> {t('communities.communitySettings')}
        </button>
      )}
      {canModerate && (
        <button type="button" onClick={() => open('reports')}>
          <Icon name="shield" /> {t('communities.reports')}
          {waiting > 0 && (
            <span className="menu-count" aria-label={t('communities.waiting', { waiting })}>
              {waiting}
            </span>
          )}
        </button>
      )}
      <button type="button" onClick={() => setNotifications(true)}>
        <Icon name="bell" /> {t('communities.notificationSettings')}
      </button>
      <hr />
      <button type="button" className="danger-item" onClick={() => void leaveOrDelete()}>
        <Icon name={isOwner ? 'trash' : 'leave'} />{' '}
        {isOwner ? t('communities.deleteCommunity') : t('communities.leaveCommunity')}
      </button>
      <FormMessage reserve={false} text={error} />
    </Popover>
  )
}

/**
 * A person in a voice channel. Others open their volume card (ADR 0024); a
 * small crossed speaker shows whom the user muted for themselves.
 */
function VoicePerson({
  person,
  me,
  speaking,
  mutedForMe,
  onOpen,
}: {
  person: OnlineMember
  me: boolean
  speaking: boolean
  mutedForMe: boolean
  onOpen: (anchor: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const content = (
    <>
      <Avatar id={person.id} name={person.display_name} size="small" avatar={person.avatar} />
      <span className="name">{person.display_name}</span>
      {speaking && <span className="visually-hidden"> {t('communities.isSpeaking')}</span>}
      <VoiceStateIcons person={person} />
      {mutedForMe && (
        <span
          className="muted-for-me"
          role="img"
          aria-label={t('communities.mutedForYou')}
          title={t('communities.mutedForYou')}
        >
          <Icon name="speakerOff" />
        </span>
      )}
    </>
  )
  if (me) return <span className="voice-person">{content}</span>
  return (
    <button
      type="button"
      className="voice-person"
      aria-haspopup="dialog"
      title={t('communities.volume')}
      onClick={(e) => onOpen(e.currentTarget)}
    >
      {content}
    </button>
  )
}
