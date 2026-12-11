// SPDX-License-Identifier: AGPL-3.0-only
import { Icon } from '../ui/Icon'
import { useCallback, useEffect, useState } from 'react'
import { listMembers, removeMember, setRole, type Member, type Role } from '../api/communities'
import { openDirect } from '../api/conversations'
import { ApiError } from '../api/http'
import { requestFriend } from '../api/social'
import { navigate } from '../router'
import { FormMessage } from '../components/Field'
import { Avatar } from '../ui/Avatar'
import { timeOut } from '../api/moderation'
import { formatDateTime } from '../ui/dates'
import { ModerationPopover } from './ModerationPopover'
import { outranks } from './roles'
import { isTimedOut } from './timeouts'

export function MembersSection({
  communityId,
  currentUserId,
  myRole,
  online,
  refreshKey,
  onLoaded,
}: {
  communityId: string
  /** Others get "Message" and "Add friend" (ADR 0015). */
  currentUserId?: string
  /** The signed-in user's role here. */
  myRole: Role
  /** Ids of members connected right now. */
  online: Set<string>
  /** Changes when the member list may have changed (joined, removed, new role). */
  refreshKey: number
  /** The members, for other parts of the page (ownership hand-over). */
  onLoaded?: (members: Member[]) => void
}) {
  const [members, setMembers] = useState<Member[]>()
  const [message, setMessage] = useState<string>()
  // Timing out or banning someone (ADR 0034), next to their row.
  const [moderating, setModerating] = useState<{
    kind: 'timeout' | 'ban'
    member: Member
    anchor: HTMLElement
  }>()

  const load = useCallback(() => {
    listMembers(communityId)
      .then((list) => {
        setMembers(list)
        onLoaded?.(list)
      })
      .catch(() => setMessage('Could not load members.'))
  }, [communityId, onLoaded])

  useEffect(load, [load, refreshKey])

  const [sent, setSent] = useState<string>()

  async function act(action: () => Promise<void>, failure: string) {
    setMessage(undefined)
    setSent(undefined)
    try {
      await action()
      load()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : failure)
    }
  }

  async function social(action: () => Promise<unknown>, failure: string) {
    setMessage(undefined)
    setSent(undefined)
    try {
      await action()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : failure)
    }
  }

  const openMessages = (m: Member) =>
    void social(
      async () => navigate(`/messages/${await openDirect(m.user_id)}`),
      'Could not open a conversation.',
    )

  const befriend = (m: Member) =>
    void social(async () => {
      const result = await requestFriend({ user_id: m.user_id })
      setSent(
        result === 'accepted'
          ? `You and ${m.display_name} are now friends.`
          : `Friend request sent to ${m.display_name}.`,
      )
    }, 'Could not send a friend request.')

  const remove = (m: Member) =>
    window.confirm(`Remove ${m.display_name} from this community?`) &&
    void act(() => removeMember(communityId, m.user_id), 'Could not remove the member.')

  const changeRole = (m: Member, role: 'moderator' | 'member') =>
    void act(() => setRole(communityId, m.user_id, role), 'Could not change the role.')

  return (
    <>
      <h3>Members{members ? ` (${members.length})` : ''}</h3>
      <div className="member-table-head" aria-hidden="true">
        <span>Member</span>
        <span>Role</span>
        <span />
      </div>
      <ul className="plain-list member-table" aria-label="Members">
        {members?.map((m) => (
          <li key={m.user_id} className="member-row">
            <span className="member-name">
              <Avatar
                id={m.user_id}
                name={m.display_name}
                size="small"
                avatar={m.avatar}
                status={online.has(m.user_id) ? 'online' : 'offline'}
              />
              <span className="visually-hidden">
                {online.has(m.user_id) ? 'online' : 'offline'}
              </span>
              <span className="member-who">
                <strong>{m.display_name}</strong>
                {isTimedOut(m) && m.timed_out_until ? (
                  <span className="timed-out-until">
                    Timed out until {formatDateTime(m.timed_out_until)}
                  </span>
                ) : (
                  m.username && <span className="muted">@{m.username}</span>
                )}
              </span>
            </span>
            <span className={`role-tag role-${m.role}`}>{m.role}</span>
            <span className="member-actions">
              {currentUserId && m.user_id !== currentUserId && (
                <>
                  <button
                    type="button"
                    className="member-action"
                    aria-label="Message"
                    title="Message"
                    onClick={() => openMessages(m)}
                  >
                    <Icon name="chat" />
                  </button>
                  <button
                    type="button"
                    className="member-action"
                    aria-label="Add friend"
                    title="Add friend"
                    onClick={() => befriend(m)}
                  >
                    <Icon name="invite" />
                  </button>
                </>
              )}
              {myRole === 'owner' && m.role === 'member' && (
                <button
                  type="button"
                  className="member-pill"
                  onClick={() => changeRole(m, 'moderator')}
                >
                  Make moderator
                </button>
              )}
              {myRole === 'owner' && m.role === 'moderator' && (
                <button
                  type="button"
                  className="member-pill"
                  onClick={() => changeRole(m, 'member')}
                >
                  Remove moderator
                </button>
              )}
              {outranks(myRole, m.role) && (
                <span className="member-danger">
                  {isTimedOut(m) ? (
                    <button
                      type="button"
                      className="member-action on"
                      aria-label="Remove timeout"
                      title="Remove timeout"
                      onClick={() =>
                        void act(
                          () => timeOut(communityId, m.user_id, 0).then(() => undefined),
                          'Could not remove the timeout.',
                        )
                      }
                    >
                      <Icon name="clock" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="member-action danger"
                      aria-label="Time out"
                      title="Time out"
                      onClick={(e) =>
                        setModerating({ kind: 'timeout', member: m, anchor: e.currentTarget })
                      }
                    >
                      <Icon name="clock" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="member-action danger"
                    aria-label="Remove"
                    title="Remove from the community"
                    onClick={() => remove(m)}
                  >
                    <Icon name="user-minus" />
                  </button>
                  <button
                    type="button"
                    className="member-action danger"
                    aria-label="Ban"
                    title="Ban"
                    onClick={(e) =>
                      setModerating({ kind: 'ban', member: m, anchor: e.currentTarget })
                    }
                  >
                    <Icon name="ban" />
                  </button>
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {/* One line for the last result: an error, or a request sent. */}
      <FormMessage text={message ?? sent} kind={message ? 'error' : 'info'} />
      {moderating && (
        <ModerationPopover
          kind={moderating.kind}
          communityId={communityId}
          member={moderating.member}
          anchor={moderating.anchor}
          onClose={() => setModerating(undefined)}
          onDone={(text) => {
            setSent(text)
            load()
          }}
        />
      )}
    </>
  )
}
