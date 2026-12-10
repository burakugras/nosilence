// SPDX-License-Identifier: AGPL-3.0-only
import { CallIdentityWarnings } from '../keys/VerifyViews'
import { useState } from 'react'
import { disconnectVoice, removeMember, setRole, type Member } from '../api/communities'
import { openDirect } from '../api/conversations'
import { ApiError } from '../api/http'
import { blockUser, requestFriend } from '../api/social'
import { FormMessage } from '../components/Field'
import { navigate } from '../router'
import { openUserSettings } from '../settings/settingsDialog'
import { liveStatusText, STATUS_LABEL, type Status } from '../presence/status'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { VoiceCards } from '../voice/VoiceCards'
import { useCommunity } from './communityContext'
import { ModerationPopover } from './ModerationPopover'
import { ReportDialog } from '../reports/ReportDialog'
import { isTimedOut } from './timeouts'
import { formatDateTime } from '../ui/dates'
import { timeOut } from '../api/moderation'
import { outranks } from './roles'

/**
 * The right column (ADR 0016): members online and offline, with their roles.
 * Clicking someone opens a card with what can be done with them.
 */
export function MembersColumn() {
  const { community, members, online, presence, membersReady, live, currentUserId, canModerate } =
    useCommunity()
  const [card, setCard] = useState<{ member: Member; anchor: HTMLElement } | null>(null)
  // The user's call in this community (ADR 0026): its people as cards, in a tab.
  const call = useCall()
  const { speaking } = useCallState()
  const callHere = call?.communityId === community.id ? call.channel : undefined
  const inCall = callHere ? live.online.filter((m) => m.voice_channel_id === callHere.id) : []
  // Joining a call shows its people at once (no frame of the members list
  // first); the user's own choice holds until the call changes.
  const callChannelId = callHere?.id ?? null
  const [chosen, setChosen] = useState<{ call: string | null; tab: 'members' | 'voice' }>()
  const tab = chosen?.call === callChannelId ? chosen.tab : callChannelId ? 'voice' : 'members'
  const setTab = (next: 'members' | 'voice') => setChosen({ call: callChannelId, tab: next })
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
            <span className="name">{m.display_name}</span>
            {text && <span className="status-text">{text}</span>}
          </span>
          {m.role !== 'member' && <span className="badge">{m.role}</span>}
          {canModerate && isTimedOut(m) && (
            <span className="timed-out" title="Timed out">
              <Icon name="clock" />
              <span className="visually-hidden">Timed out</span>
            </span>
          )}
          {/* Last, so the name starts with the visible text (WCAG 2.5.3, ADR 0059). */}
          <span className="visually-hidden">, {STATUS_LABEL[status]}</span>
        </button>
      </li>
    )
  }

  // Nothing until the list and who is online are known: no "Online — 0" flash.
  if (!membersReady) return <aside className="members" aria-label="Members" aria-busy="true" />

  const showVoice = !!callHere && tab === 'voice'
  return (
    <aside className="members" aria-label="Members">
      {callHere && (
        <div className="column-tabs" role="tablist" aria-label="Right column">
          <button
            type="button"
            role="tab"
            aria-selected={!showVoice}
            onClick={() => setTab('members')}
          >
            Members
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showVoice}
            onClick={() => setTab('voice')}
          >
            <Icon name="speaker" />
            {callHere.name} · {inCall.length}
          </button>
        </div>
      )}
      {showVoice ? (
        <>
          <CallIdentityWarnings people={inCall} />
          <VoiceCards people={inCall} speaking={speaking} currentUserId={currentUserId} />
        </>
      ) : (
        <MembersList on={on} off={off} row={row} />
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
  return (
    <>
      <p className="section-title">Online — {on.length}</p>
      <ul className="plain-list side-members" aria-label="Members online">
        {on.map((m) => row(m, true))}
      </ul>
      <p className="section-title">Offline — {off.length}</p>
      <ul className="plain-list side-members" aria-label="Members offline">
        {off.map((m) => row(m, false))}
      </ul>
    </>
  )
}

function MemberCard({
  member,
  anchor,
  onClose,
}: {
  member: Member
  anchor: HTMLElement
  onClose: () => void
}) {
  const { community, myRole, currentUserId, live, online, presence, canModerate } = useCommunity()
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<string>()
  // Timing out or banning opens its own panel in place of the card.
  const [moderate, setModerate] = useState<'timeout' | 'ban'>()
  // Reporting them to the moderators (ADR 0053) opens its own window.
  const [reporting, setReporting] = useState(false)
  const self = member.user_id === currentUserId
  const inVoice = live.online.some((m) => m.id === member.user_id && m.voice_channel_id)

  /** Runs an action; the card closes afterwards unless it shows `keepOpenWith`. */
  async function act(action: () => Promise<unknown>, keepOpenWith?: string) {
    setError(undefined)
    try {
      await action()
      if (keepOpenWith === undefined) onClose()
      else if (keepOpenWith) setDone(keepOpenWith)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    }
  }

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
    <Popover anchor={anchor} side="left" label={member.display_name} onClose={onClose}>
      <div className="card-head">
        <Avatar
          id={member.user_id}
          name={member.display_name}
          avatar={member.avatar}
          status={status}
        />
        <div>
          <strong>{member.display_name}</strong>
          {member.username && <div className="muted">@{member.username}</div>}
          <div className="muted">{STATUS_LABEL[status]}</div>
          {member.role !== 'member' && <span className="badge">{member.role}</span>}
        </div>
      </div>
      {statusText && <p className="card-status">{statusText}</p>}
      {canModerate && isTimedOut(member) && member.timed_out_until && (
        <p className="card-status timed-out-note">
          <Icon name="clock" /> Timed out until {formatDateTime(member.timed_out_until)}
        </p>
      )}
      <div className="menu">
        {self ? (
          <button
            type="button"
            onClick={() => {
              onClose()
              openUserSettings('privacy')
            }}
          >
            <Icon name="gear" /> Edit username and privacy
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                void act(async () => navigate(`/messages/${await openDirect(member.user_id)}`))
              }
            >
              <Icon name="chat" /> Message
            </button>
            <button
              type="button"
              onClick={() =>
                void act(async () => {
                  const result = await requestFriend({ user_id: member.user_id })
                  setDone(
                    result === 'accepted'
                      ? `You and ${member.display_name} are now friends.`
                      : 'Friend request sent.',
                  )
                }, '')
              }
            >
              <Icon name="plus" /> Add friend
            </button>
            {myRole === 'owner' && member.role !== 'owner' && <hr />}
            {myRole === 'owner' && member.role === 'member' && (
              <button
                type="button"
                onClick={() => void act(() => setRole(community.id, member.user_id, 'moderator'))}
              >
                Make moderator
              </button>
            )}
            {myRole === 'owner' && member.role === 'moderator' && (
              <button
                type="button"
                onClick={() => void act(() => setRole(community.id, member.user_id, 'member'))}
              >
                Remove moderator
              </button>
            )}
            {outranks(myRole, member.role) && inVoice && (
              <button
                type="button"
                className="danger-item"
                onClick={() => void act(() => disconnectVoice(community.id, member.user_id))}
              >
                Disconnect from voice
              </button>
            )}
            {outranks(myRole, member.role) &&
              (isTimedOut(member) ? (
                <button
                  type="button"
                  onClick={() => void act(() => timeOut(community.id, member.user_id, 0))}
                >
                  Remove timeout
                </button>
              ) : (
                <button
                  type="button"
                  className="danger-item"
                  onClick={() => setModerate('timeout')}
                >
                  Time out…
                </button>
              ))}
            {outranks(myRole, member.role) && (
              <button
                type="button"
                className="danger-item"
                onClick={() =>
                  window.confirm(`Remove ${member.display_name} from this community?`) &&
                  void act(() => removeMember(community.id, member.user_id))
                }
              >
                Remove from community
              </button>
            )}
            {outranks(myRole, member.role) && (
              <button type="button" className="danger-item" onClick={() => setModerate('ban')}>
                Ban…
              </button>
            )}
            <hr />
            <button type="button" className="danger-item" onClick={() => setReporting(true)}>
              Report…
            </button>
            <button
              type="button"
              className="danger-item"
              onClick={() =>
                window.confirm(
                  `Block ${member.display_name}? You will not get messages or friend requests from them, and they are not told.`,
                ) && void act(() => blockUser(member.user_id), `${member.display_name} is blocked.`)
              }
            >
              Block
            </button>
          </>
        )}
      </div>
      {done && (
        <p className="form-info" role="status">
          {done}
        </p>
      )}
      <FormMessage reserve={false} text={error} />
    </Popover>
  )
}
