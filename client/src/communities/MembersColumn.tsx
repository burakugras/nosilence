// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { roleLabel } from './roles'
import { CallIdentityWarnings } from '../keys/VerifyViews'
import { useRef, useState } from 'react'
import { disconnectVoice, removeMember, setRole, type Member } from '../api/communities'
import { openDirect } from '../api/conversations'
import { blockUser } from '../api/social'
import { navigate } from '../router'
import { openUserSettings } from '../settings/settingsDialog'
import { liveStatusText, statusLabel, type Status } from '../presence/status'
import { useCardActions } from '../social/cardActions'
import { FriendAction, PersonCardHead } from '../social/PersonCard'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { useGrowing } from '../ui/growing'
import { useListKeys } from '../ui/listKeys'
import { Skeleton } from '../ui/Skeleton'
import { useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { VoiceCards } from '../voice/VoiceCards'
import { useCommunity } from './communityContext'
import { ModerationPopover } from './ModerationPopover'
import { ReportDialog } from '../reports/ReportDialog'
import { isTimedOut } from './timeouts'
import { whenAhead } from './when'
import { timeOut } from '../api/moderation'
import { shownName } from './channelName'
import { outranks } from './roles'
import { confirmAction } from '../ui/confirm'
import { GameLine } from '../games/GameViews'

/**
 * The right column (ADR 0016): members online and offline, with their roles.
 * Clicking someone opens a card with what can be done with them.
 */
export function MembersColumn() {
  const { t } = useTranslation()
  const {
    community,
    members,
    online,
    presence,
    membersReady,
    live,
    currentUserId,
    canModerate,
    openChannelId,
  } = useCommunity()
  const [card, setCard] = useState<{ member: Member; anchor: HTMLElement } | null>(null)
  // One stop for Tab, arrows inside (ADR 0090); the tabs are one row.
  const column = useRef<HTMLElement>(null)
  useListKeys(column, membersReady)
  // The user's call in this community (ADR 0026): its people as cards, in a tab.
  const call = useCall()
  const { speaking } = useCallState()
  const callHere =
    call?.kind === 'channel' && call.communityId === community.id ? call.channel : undefined
  const callName = callHere ? shownName(callHere.name) : ''
  const inCall = callHere ? live.online.filter((m) => m.voice_channel_id === callHere.id) : []
  // Joining a call shows its people at once (no frame of the members list
  // first); the user's own choice holds until the call changes. On the
  // room's own page its people are round the table already (ADR 0071), so
  // the members come first there (ADR 0074).
  const callChannelId = callHere?.id ?? null
  const onRoomPage = !!callChannelId && openChannelId === callChannelId
  const place = `${callChannelId}:${onRoomPage}`
  const [chosen, setChosen] = useState<{ place: string; tab: 'members' | 'voice' }>()
  const tab =
    chosen?.place === place ? chosen.tab : callChannelId && !onRoomPage ? 'voice' : 'members'
  const setTab = (next: 'members' | 'voice') => setChosen({ place, tab: next })
  const on = members.filter((m) => online.has(m.user_id))
  const off = members.filter((m) => !online.has(m.user_id))

  const row = (m: Member, isOnline: boolean) => {
    const p = presence.get(m.user_id)
    const status: Status = isOnline ? (p?.status ?? 'online') : 'offline'
    const text = isOnline ? liveStatusText(p?.status_text, p?.status_expires_at) : null
    return (
      <li key={m.user_id}>
        <button
          type="button"
          className={isOnline ? 'member' : 'member offline'}
          aria-haspopup="dialog"
          onClick={(e) => setCard({ member: m, anchor: e.currentTarget })}
        >
          <Avatar id={m.user_id} name={m.display_name} avatar={m.avatar} status={status} />
          <span className="name-and-status">
            <span className="name" title={m.display_name}>
              {m.display_name}
            </span>
            {/* Playing says more than the status text, and only while it lasts. */}
            {isOnline && p?.game ? (
              <GameLine game={p.game} />
            ) : (
              text && <span className="status-text">{text}</span>
            )}
          </span>
          {/* Small marks, so the room is the name's (ADR 0211). */}
          <span className="member-marks">
            {canModerate && isTimedOut(m) && (
              <span className="timed-out" title={t('communities.timedOut')}>
                <Icon name="clock" />
                <span className="visually-hidden">{t('communities.timedOut')}</span>
              </span>
            )}
            {m.role !== 'member' && (
              <span className="member-role" title={roleLabel(m.role)}>
                <Icon name={m.role === 'owner' ? 'crown' : 'shield'} />
                <span className="visually-hidden">{roleLabel(m.role)}</span>
              </span>
            )}
          </span>
          {/* Last, so the name starts with the visible text (WCAG 2.5.3, ADR 0059). */}
          <span className="visually-hidden">, {statusLabel(status)}</span>
        </button>
      </li>
    )
  }

  // Nothing until the list and who is online are known: no "Online — 0" flash.
  if (!membersReady)
    return (
      <aside className="members" aria-label={t('communities.members')} aria-busy="true">
        <Skeleton kind="people" rows={6} label={t('communities.loadingMembers')} />
      </aside>
    )

  const showVoice = !!callHere && tab === 'voice'
  return (
    <aside
      ref={column}
      className="members"
      aria-label={t('communities.members')}
      data-region="members"
    >
      {callHere && (
        <div
          className="column-tabs"
          role="tablist"
          aria-label={t('communities.rightColumn')}
          data-keys-row
        >
          <button
            type="button"
            role="tab"
            aria-selected={!showVoice}
            onClick={() => setTab('members')}
          >
            {t('communities.members')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showVoice}
            title={onRoomPage ? callName : t('communities.open', { name: callName })}
            onClick={() => {
              setTab('voice')
              // Away from the room, its name takes the user there (ADR 0078).
              if (!onRoomPage) navigate(`/c/${community.id}/${callHere.id}`)
            }}
          >
            <Icon name="speaker" />
            <span className="column-tab-name">{callName}</span>{' '}
            <span className="column-tab-count">· {inCall.length}</span>
          </button>
        </div>
      )}
      {showVoice ? (
        <>
          <CallIdentityWarnings people={inCall} />
          <VoiceCards people={inCall} speaking={speaking} currentUserId={currentUserId} />
        </>
      ) : (
        <MembersList key={community.id} on={on} off={off} row={row} />
      )}
      {card && (
        <MemberCard member={card.member} anchor={card.anchor} onClose={() => setCard(null)} />
      )}
    </aside>
  )
}

function MembersList({
  on,
  off,
  row,
}: {
  on: Member[]
  off: Member[]
  row: (m: Member, isOnline: boolean) => React.ReactNode
}) {
  const { t } = useTranslation()
  const { drawn, end } = useGrowing(on.length + off.length)
  return (
    <>
      <p className="section-title">{t('communities.online', { length: on.length })}</p>
      <ul className="plain-list side-members" aria-label={t('communities.membersOnline')}>
        {on.slice(0, drawn).map((m) => row(m, true))}
      </ul>
      {off.length > 0 && drawn > on.length && (
        <>
          <p className="section-title">{t('communities.offline', { length: off.length })}</p>
          <ul className="plain-list side-members" aria-label={t('communities.membersOffline')}>
            {off.slice(0, drawn - on.length).map((m) => row(m, false))}
          </ul>
        </>
      )}
      {end}
    </>
  )
}

/**
 * A member's card (ADR 0016, ADR 0069): the person's card with their role, and
 * what the user may do with them here.
 */
export function MemberCard({
  member,
  anchor,
  side = 'left',
  onClose,
}: {
  member: Member
  anchor: HTMLElement
  /** Left of the members column; below a name in a channel. */
  side?: 'left' | 'below'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { community, myRole, currentUserId, live, online, presence, canModerate } = useCommunity()
  // Timing out or banning opens its own panel in place of the card.
  const [moderate, setModerate] = useState<'timeout' | 'ban'>()
  // Reporting them to the moderators (ADR 0053) opens its own window.
  const [reporting, setReporting] = useState(false)
  const { act, messages } = useCardActions(onClose)
  const self = member.user_id === currentUserId
  const inVoice = live.online.some((m) => m.id === member.user_id && m.voice_channel_id)
  const person = { ...member, id: member.user_id }

  const p = presence.get(member.user_id)
  const status: Status = online.has(member.user_id) ? (p?.status ?? 'online') : 'offline'
  const statusText =
    status === 'offline' ? null : liveStatusText(p?.status_text, p?.status_expires_at)

  if (moderate)
    return (
      <ModerationPopover
        kind={moderate}
        communityId={community.id}
        member={member}
        anchor={anchor}
        onClose={onClose}
      />
    )

  if (reporting)
    return (
      <ReportDialog
        communityId={community.id}
        communityName={community.name}
        subject={{ kind: 'member', userId: member.user_id, name: member.display_name }}
        onClose={onClose}
      />
    )

  return (
    <Popover
      anchor={anchor}
      side={side}
      label={member.display_name}
      onClose={onClose}
      className="person-card"
    >
      <PersonCardHead
        person={person}
        status={status}
        statusText={statusText}
        game={status === 'offline' ? null : p?.game}
        badge={member.role !== 'member' && <span className="badge">{roleLabel(member.role)}</span>}
      />
      {canModerate && isTimedOut(member) && member.timed_out_until && (
        <p className="card-status timed-out-note">
          <Icon name="clock" />{' '}
          {t('communities.timedOutUntil', { value: whenAhead(member.timed_out_until) })}
        </p>
      )}
      <div className="menu">
        {self ? (
          <button
            type="button"
            onClick={() => {
              onClose()
              openUserSettings('profile')
            }}
          >
            <Icon name="gear" /> {t('social.editProfile')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                void act(async () => navigate(`/messages/${await openDirect(member.user_id)}`))
              }
            >
              <Icon name="chat" /> {t('communities.message')}
            </button>
            <FriendAction person={person} act={act} />
            {myRole === 'owner' && member.role !== 'owner' && <hr />}
            {myRole === 'owner' && member.role === 'member' && (
              <button
                type="button"
                onClick={() => void act(() => setRole(community.id, member.user_id, 'moderator'))}
              >
                <Icon name="shield" /> {t('communities.makeModerator')}
              </button>
            )}
            {myRole === 'owner' && member.role === 'moderator' && (
              <button
                type="button"
                onClick={() => void act(() => setRole(community.id, member.user_id, 'member'))}
              >
                <Icon name="shield" /> {t('communities.removeModerator')}
              </button>
            )}
            {outranks(myRole, member.role) && inVoice && (
              <button
                type="button"
                className="danger-item"
                onClick={() => void act(() => disconnectVoice(community.id, member.user_id))}
              >
                <Icon name="leave" /> {t('communities.disconnectFromVoice')}
              </button>
            )}
            {outranks(myRole, member.role) &&
              (isTimedOut(member) ? (
                <button
                  type="button"
                  onClick={() => void act(() => timeOut(community.id, member.user_id, 0))}
                >
                  <Icon name="clock" /> {t('communities.removeTimeout')}
                </button>
              ) : (
                <button
                  type="button"
                  className="danger-item"
                  onClick={() => setModerate('timeout')}
                >
                  <Icon name="clock" /> {t('communities.timeOut')}
                </button>
              ))}
            {outranks(myRole, member.role) && (
              <button
                type="button"
                className="danger-item"
                onClick={async () => {
                  const text = t('communities.removeFromThisCommunity', {
                    displayName: member.display_name,
                  })
                  if (await confirmAction(text, t('ui.removeIt')))
                    void act(() => removeMember(community.id, member.user_id))
                }}
              >
                <Icon name="user-minus" /> {t('communities.removeFromCommunity')}
              </button>
            )}
            {outranks(myRole, member.role) && (
              <button type="button" className="danger-item" onClick={() => setModerate('ban')}>
                <Icon name="ban" /> {t('communities.ban')}
              </button>
            )}
            <hr />
            <button type="button" className="danger-item" onClick={() => setReporting(true)}>
              <Icon name="flag" /> {t('communities.report')}
            </button>
            <button
              type="button"
              className="danger-item"
              onClick={async () => {
                const text = t('communities.blockYouWillNotGet', {
                  displayName: member.display_name,
                })
                if (await confirmAction(text, t('ui.blockIt')))
                  void act(
                    () => blockUser(member.user_id),
                    t('communities.isBlocked', { displayName: member.display_name }),
                  )
              }}
            >
              <Icon name="user-x" /> {t('communities.block')}
            </button>
          </>
        )}
      </div>
      {messages}
    </Popover>
  )
}
