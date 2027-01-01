// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { roleLabel } from './roles'
import { Icon } from '../ui/Icon'
import { useCallback, useEffect, useState } from 'react'
import { Awaited } from '../ui/Awaited'
import { listMembers, removeMember, setRole, type Member, type Role } from '../api/communities'
import { openDirect } from '../api/conversations'
import { ApiError } from '../api/http'
import { requestFriend } from '../api/social'
import { navigate } from '../router'
import { FormMessage } from '../components/Field'
import { Avatar } from '../ui/Avatar'
import { useGrowing } from '../ui/growing'
import { EmptyState } from '../ui/EmptyState'
import { timeOut } from '../api/moderation'
import { whenAhead } from './when'
import { ModerationPopover } from './ModerationPopover'
import { outranks } from './roles'
import { isTimedOut } from './timeouts'
import { statusLabel } from '../presence/status'
import { fold } from '../switcher/match'
import { confirmAction } from '../ui/confirm'
import { useKeptState } from '../data/useKeptState'
import { useFriendship } from '../social/friendsStore'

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
  const { t } = useTranslation()
  const [members, setMembers] = useKeptState<Member[]>(`members:${communityId}`)
  const [message, setMessage] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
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
        setFailed(false)
        onLoaded?.(list)
      })
      .catch(() => setFailed(true))
  }, [communityId, onLoaded, setMembers])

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
      t('communities.couldNotOpenAConversation'),
    )

  const befriend = (m: Member) =>
    void social(async () => {
      const result = await requestFriend({ user_id: m.user_id })
      setSent(
        result === 'accepted'
          ? t('communities.youAndAreNowFriends', { displayName: m.display_name })
          : t('communities.friendRequestSentTo', { displayName: m.display_name }),
      )
    }, t('communities.couldNotSendAFriend'))

  const remove = async (m: Member) => {
    const text = t('communities.removeFromThisCommunity', { displayName: m.display_name })
    if (!(await confirmAction(text, t('ui.removeIt')))) return
    void act(() => removeMember(communityId, m.user_id), t('communities.couldNotRemoveTheMember'))
  }

  const changeRole = (m: Member, role: 'moderator' | 'member') =>
    void act(() => setRole(communityId, m.user_id, role), t('communities.couldNotChangeTheRole'))

  // Members by name or username, accents and case aside (ADR 0096).
  const wanted = fold(query.trim())
  const shown = wanted
    ? members?.filter((m) => fold(`${m.display_name} ${m.username ?? ''}`).includes(wanted))
    : members
  const { drawn, end } = useGrowing(shown?.length ?? 0)
  // The list last seen stays, and says it may be old.
  const stale = members && failed ? t('communities.couldNotLoadMembers') : undefined

  return (
    <>
      <div className="members-head">
        <h3>
          {t('communities.members')}
          {members ? ` (${members.length})` : ''}
        </h3>
        <input
          type="search"
          className="member-search"
          aria-label={t('communities.findAMember')}
          placeholder={t('communities.findAMember')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {!members ? (
        <Awaited failed={failed} again={load} kind="people" className="compact" />
      ) : shown?.length === 0 ? (
        <EmptyState className="compact">
          <p>{t('communities.noMemberMatches', { text: query.trim() })}</p>
        </EmptyState>
      ) : (
        <div className="member-grid">
          <div className="member-table-head" aria-hidden="true">
            <span>{t('communities.role_member')}</span>
            <span>{t('communities.role')}</span>
            <span />
          </div>
          <ul className="plain-list member-table" aria-label={t('communities.members')}>
            {shown?.slice(0, drawn).map((m) => (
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
                    {statusLabel(online.has(m.user_id) ? 'online' : 'offline')}
                  </span>
                  <span className="member-who">
                    <strong title={m.display_name}>{m.display_name}</strong>
                    {isTimedOut(m) && m.timed_out_until ? (
                      <span className="timed-out-until">
                        {t('communities.timedOutUntil', {
                          value: whenAhead(m.timed_out_until),
                        })}
                      </span>
                    ) : (
                      m.username && (
                        <span className="muted" title={`@${m.username}`}>
                          @{m.username}
                        </span>
                      )
                    )}
                  </span>
                </span>
                <span className={`role-tag role-${m.role}`}>{roleLabel(m.role)}</span>
                <span className="member-actions">
                  {currentUserId && m.user_id !== currentUserId && (
                    <>
                      <button
                        type="button"
                        className="member-action"
                        aria-label={t('communities.message')}
                        title={t('communities.message')}
                        onClick={() => openMessages(m)}
                      >
                        <Icon name="chat" />
                      </button>
                      <AddFriendButton userId={m.user_id} onClick={() => befriend(m)} />
                    </>
                  )}
                  {myRole === 'owner' && m.role === 'member' && (
                    <button
                      type="button"
                      className="member-pill"
                      onClick={() => changeRole(m, 'moderator')}
                    >
                      {t('communities.makeModerator')}
                    </button>
                  )}
                  {myRole === 'owner' && m.role === 'moderator' && (
                    <button
                      type="button"
                      className="member-pill"
                      onClick={() => changeRole(m, 'member')}
                    >
                      {t('communities.removeModerator')}
                    </button>
                  )}
                  {outranks(myRole, m.role) && (
                    <span className="member-danger">
                      {isTimedOut(m) ? (
                        <button
                          type="button"
                          className="member-action on"
                          aria-label={t('communities.removeTimeout')}
                          title={t('communities.removeTimeout')}
                          onClick={() =>
                            void act(
                              () => timeOut(communityId, m.user_id, 0).then(() => undefined),
                              t('communities.couldNotRemoveTheTimeout'),
                            )
                          }
                        >
                          <Icon name="clock" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="member-action danger"
                          aria-label={t('communities.timeOut2')}
                          title={t('communities.timeOut2')}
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
                        aria-label={t('communities.remove2')}
                        title={t('communities.removeFromTheCommunity')}
                        onClick={() => remove(m)}
                      >
                        <Icon name="user-minus" />
                      </button>
                      <button
                        type="button"
                        className="member-action danger"
                        aria-label={t('communities.ban2')}
                        title={t('communities.ban2')}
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
          {end}
        </div>
      )}
      {/* One line for the last result: an error, or a request sent. */}
      <FormMessage text={message ?? stale ?? sent} kind={message || stale ? 'error' : 'info'} />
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

/**
 * "Add friend", or "Accept friend request" when they asked; nothing once
 * friends or asked by the user (as the person card, ADR 0015).
 */
function AddFriendButton({ userId, onClick }: { userId: string; onClick: () => void }) {
  const { t } = useTranslation()
  const friendship = useFriendship(userId)
  if (friendship === 'friend' || friendship === 'sent') return null
  const label =
    friendship === 'asked' ? t('social.acceptFriendRequest') : t('communities.addFriend')
  return (
    <button
      type="button"
      className="member-action"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name="invite" />
    </button>
  )
}
