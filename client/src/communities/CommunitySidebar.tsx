// SPDX-License-Identifier: AGPL-3.0-only
import { SwitcherButton } from '../switcher/SwitcherButton'
import { NotificationList } from '../notifications/NotificationList'
import type { Level } from '../api/notificationSettings'
import { channelLevel, communityLevel, levelIcon, useLevels } from '../notifications/levels'
import { NotificationMenu } from '../notifications/NotificationMenu'
import { useState } from 'react'
import { deleteCommunity, disconnectVoice, leaveCommunity, type Channel } from '../api/communities'
import { ApiError } from '../api/http'
import { requestChannelJoin } from '../api/voice'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { openCommunitySettings } from '../settings/settingsDialog'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { useOpenReports } from '../reports/reportCount'
import { Popover } from '../ui/Popover'
import { startCall, useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { usePeopleAudio } from '../voice/peopleAudio'
import { watchScreen } from '../voice/screenShare'
import { PersonAudioCard } from '../voice/PersonAudioCard'
import type { OnlineMember } from '../gateway/types'
import { channelPlace } from './channelName'
import { useCommunity } from './communityContext'
import { groups, toggleCategory, useCollapsedCategories } from './channelLayout'
import { refreshCommunities } from './communityList'
import { EventsEntry } from './events/EventsEntry'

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
  const view = useCommunity()
  const {
    community,
    categories,
    channels,
    live,
    currentUserId,
    canModerate,
    unread,
    mentions,
    openChannelId,
  } = view
  useLevels()
  // Reports waiting for the moderators (ADR 0053), next to the name.
  const waitingReports = useOpenReports(community.id, canModerate)
  const [bell, setBell] = useState<{ channel: Channel; anchor: HTMLElement } | null>(null)
  const [communityBell, setCommunityBell] = useState<HTMLElement | null>(null)
  const call = useCall()
  const { speaking } = useCallState()
  // Someone's volume card (ADR 0024), opened from their line in a voice channel.
  const [audioFor, setAudioFor] = useState<{ person: OnlineMember; anchor: HTMLElement } | null>(
    null,
  )
  const peopleAudio = usePeopleAudio()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [joining, setJoining] = useState<string>()
  const [message, setMessage] = useState<string>()

  /** Joins (or is already in) the channel: true; it failed: false. */
  async function joinChannel(channel: Channel): Promise<boolean> {
    if (call?.channel.id === channel.id) return true
    setJoining(channel.id)
    setMessage(undefined)
    const startedAt = performance.now()
    try {
      const granted = await join(channel.id)
      startCall({
        communityId: community.id,
        communityName: community.name,
        channel,
        join: granted,
        startedAt,
      })
      return true
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Could not join the channel.')
      return false
    } finally {
      setJoining(undefined)
    }
  }

  const collapsed = useCollapsedCategories()
  const waiting = notificationCount(
    channels.map((c) => ({
      level: channelLevel(community.id, c.id),
      unread: unread[c.id] ?? 0,
      mentions: mentions[c.id] ?? 0,
    })),
  )

  const textRow = (c: Extract<Channel, { kind: 'text' }>) => {
    const count = unread[c.id] ?? 0
    const mentioned = mentions[c.id] ?? 0
    const level = channelLevel(community.id, c.id)
    const muted = level === 'none'
    return (
      <li key={c.id} className="channel-entry">
        <Link
          to={`/c/${community.id}/${c.id}`}
          className={['side-item', count > 0 && !muted && 'unread', muted && 'muted']
            .filter(Boolean)
            .join(' ')}
          aria-current={c.id === openChannelId ? 'page' : undefined}
          aria-label={
            `#${c.name}` +
            (mentioned > 0 ? `, ${mentioned} mentions` : '') +
            (count > 0 ? `, ${count} unread` : '') +
            (muted ? ', muted' : '')
          }
        >
          <Icon name="hash" />
          <span className="name">{c.name}</span>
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
          aria-label={`Notifications for #${c.name}`}
          aria-haspopup="dialog"
          title="Notifications"
          onClick={(e) => setBell({ channel: c, anchor: e.currentTarget })}
        >
          <Icon name={levelIcon(level)} />
        </button>
      </li>
    )
  }

  const voiceRow = (c: Extract<Channel, { kind: 'voice' }>) => {
    const inside = live.online.filter((m) => m.voice_channel_id === c.id)
    const current = call?.channel.id === c.id
    const count = unread[c.id] ?? 0
    const mentioned = mentions[c.id] ?? 0
    const level = channelLevel(community.id, c.id)
    const muted = level === 'none'
    const shownCount = mentioned > 0 ? mentioned : muted ? 0 : count
    return (
      <li key={c.id} className="voice-entry">
        <div className="voice-line">
          <button
            type="button"
            // In the call: green and "Connected", not the grey of the open
            // text channel, so the two never look both selected.
            className={current ? 'side-item joined' : 'side-item'}
            aria-label={current ? `${c.name}, connected` : `Join ${c.name}`}
            disabled={joining !== undefined}
            onClick={() => void joinChannel(c)}
          >
            <Icon name="speaker" />
            <span className="name">{c.name}</span>
            <span className="capacity">
              {joining === c.id
                ? 'Joining…'
                : current
                  ? 'Connected'
                  : `${inside.length}/${c.capacity}`}
            </span>
          </button>
          <button
            type="button"
            className="icon-button channel-bell"
            aria-label={`Notifications for ${c.name} chat`}
            aria-haspopup="dialog"
            title="Notifications"
            onClick={(e) => setBell({ channel: c, anchor: e.currentTarget })}
          >
            <Icon name={levelIcon(level)} />
          </button>
          {/* Its chat (ADR 0037): opens in the middle, joined or not. */}
          <Link
            to={`/c/${community.id}/${c.id}`}
            className={['icon-button', 'voice-chat', count > 0 && !muted && 'unread']
              .filter(Boolean)
              .join(' ')}
            aria-current={c.id === openChannelId ? 'page' : undefined}
            aria-label={
              `${c.name} chat` +
              (mentioned > 0 ? `, ${mentioned} mentions` : '') +
              (count > 0 ? `, ${count} unread` : '') +
              (muted ? ', muted' : '')
            }
            title="Chat"
          >
            <Icon name="chat" />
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
          <ul className="voice-people" aria-label={`In ${c.name}`}>
            {inside.map((m) => (
              <li key={m.id} className={speaking.includes(m.id) ? 'speaking' : undefined}>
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
                      aria-label={`Watch ${m.display_name}'s screen`}
                      title="Watch"
                      onClick={() => watchScreen(m.id)}
                    >
                      LIVE
                    </button>
                  ) : m.id === currentUserId ? (
                    <span className="live-pill" title="You are sharing your screen">
                      LIVE
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="live-pill"
                      aria-label={`Join ${c.name} and watch ${m.display_name}'s screen`}
                      title="Join and watch"
                      disabled={joining !== undefined}
                      onClick={() => void joinChannel(c).then((ok) => ok && watchScreen(m.id))}
                    >
                      LIVE
                    </button>
                  ))}
                {canModerate && m.id !== currentUserId && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Disconnect ${m.display_name}`}
                    title="Disconnect from voice"
                    onClick={() =>
                      void disconnectVoice(community.id, m.id).catch((e) =>
                        setMessage(e instanceof ApiError ? e.message : 'Could not disconnect.'),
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
      <div className="side-header community-header">
        <button
          type="button"
          className="community-name"
          aria-haspopup="menu"
          aria-expanded={!!menuAnchor}
          onClick={(e) => setMenuAnchor(menuAnchor ? null : e.currentTarget)}
        >
          <span>{community.name}</span>
          {waitingReports > 0 && (
            <span
              className="report-badge"
              title={`${waitingReports} ${waitingReports === 1 ? 'report' : 'reports'} waiting`}
            >
              {waitingReports > 9 ? '9+' : waitingReports}
              <span className="visually-hidden"> reports waiting</span>
            </span>
          )}
          <Icon name="chevron" />
        </button>
        <SwitcherButton compact />
        {/* Burak's choice: the last notifications one click away, with how many
            unread messages would notify at the levels (ADR 0018, 0019). The
            levels themselves are in the community name's menu. */}
        <button
          type="button"
          className="icon-button header-bell"
          aria-haspopup="dialog"
          aria-label={
            `Notifications for ${community.name}` + (waiting > 0 ? `, ${waiting} new` : '')
          }
          title="Notifications"
          onClick={(e) => setCommunityBell(communityBell ? null : e.currentTarget)}
        >
          <Icon name={communityLevel(community.id) === 'all' ? 'bell' : 'bellOff'} />
          {waiting > 0 && (
            <span className="bell-count" aria-hidden="true">
              {waiting > 10 ? '10+' : waiting}
            </span>
          )}
        </button>
      </div>
      {menuAnchor && <CommunityMenu anchor={menuAnchor} onClose={() => setMenuAnchor(null)} />}
      {communityBell && (
        <NotificationList
          communityId={community.id}
          communityName={community.name}
          anchor={communityBell}
          onClose={() => setCommunityBell(null)}
        />
      )}

      <nav className="side-list" aria-label={`${community.name} channels`}>
        <EventsEntry onJoin={(c) => void joinChannel(c)} />
        {groups(categories, channels).map(({ category, channels: inGroup }) => {
          if (!category && inGroup.length === 0) return null
          const label = category?.name ?? 'Channels'
          const closed = !!category && collapsed.has(category.id)
          // A collapsed category still shows what needs the user: unread or
          // mentioning channels, the open one, and voice channels in use.
          const shown = closed
            ? inGroup.filter(
                (c) =>
                  c.id === openChannelId ||
                  (mentions[c.id] ?? 0) > 0 ||
                  ((unread[c.id] ?? 0) > 0 && channelLevel(community.id, c.id) !== 'none') ||
                  (c.kind === 'voice' &&
                    (call?.channel.id === c.id ||
                      live.online.some((m) => m.voice_channel_id === c.id))),
              )
            : inGroup
          return (
            <section key={category?.id ?? 'loose'} className="channel-group">
              {category && (
                <button
                  type="button"
                  className="section-title category-toggle"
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
          label={`${audioFor.person.display_name}'s volume`}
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
          defaultLabel={LEVEL_LABEL[communityLevel(community.id)]}
          anchor={bell.anchor}
          onClose={() => setBell(null)}
        />
      )}
    </>
  )
}

const LEVEL_LABEL = { all: 'all messages', mentions: 'only mentions', none: 'nothing' } as const

/** Unread messages that would notify: all unread, only mentions, or none, by level. */
function notificationCount(channels: { level: Level; unread: number; mentions: number }[]) {
  return channels.reduce(
    (sum, c) => sum + (c.level === 'all' ? c.unread : c.level === 'mentions' ? c.mentions : 0),
    0,
  )
}

/** The community name's menu: invite, settings, leave or delete. */
function CommunityMenu({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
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
    const sure = window.confirm(
      isOwner
        ? `Delete "${community.name}" for everyone? This cannot be undone.`
        : `Leave "${community.name}"? You will need a new invite to come back.`,
    )
    if (!sure) return
    try {
      await (isOwner ? deleteCommunity(community.id) : leaveCommunity(community.id))
      onClose()
      await refreshCommunities()
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    }
  }

  const open = (section: string) => {
    onClose()
    openCommunitySettings(community.id, section)
  }

  return (
    <Popover anchor={anchor} label={`${community.name} menu`} onClose={onClose} className="menu">
      {canModerate && (
        <button type="button" onClick={() => open('invites')}>
          <Icon name="invite" /> Invite people
        </button>
      )}
      {canModerate && (
        <button type="button" onClick={() => open(isOwner ? 'overview' : 'members')}>
          <Icon name="gear" /> Community settings
        </button>
      )}
      {canModerate && (
        <button type="button" onClick={() => open('reports')}>
          <Icon name="shield" /> Reports
          {waiting > 0 && (
            <span className="menu-count" aria-label={`${waiting} waiting`}>
              {waiting}
            </span>
          )}
        </button>
      )}
      <button type="button" onClick={() => setNotifications(true)}>
        <Icon name="bell" /> Notification settings
      </button>
      <hr />
      <button type="button" className="danger-item" onClick={() => void leaveOrDelete()}>
        <Icon name="leave" /> {isOwner ? 'Delete community' : 'Leave community'}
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
  const content = (
    <>
      <Avatar id={person.id} name={person.display_name} size="small" avatar={person.avatar} />
      <span className="name">{person.display_name}</span>
      {speaking && <span className="visually-hidden"> is speaking</span>}
      {mutedForMe && (
        <span className="muted-for-me" role="img" aria-label="Muted for you" title="Muted for you">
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
      title="Volume"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      {content}
    </button>
  )
}
