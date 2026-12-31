// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import { listBans } from '../api/moderation'
import { listFriends, type Person } from '../api/social'
import { FormMessage } from '../components/Field'
import { useFriendsPresence, useFriendsPresenceKnown } from '../presence/friendsPresence'
import { statusLabel } from '../presence/status'
import { fold } from '../search/terms'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { LoadFailed } from '../ui/LoadFailed'
import { Skeleton } from '../ui/Skeleton'
import { useCommunity } from './communityContext'
import { inviteFriend, refreshInvited, useInvited } from './friendInvites'

/** With more friends than this, a field to find one. */
const SEARCH_FROM = 6

/** The friends who can be invited (ADR 0199), each with a button that does it. */
export function InviteFriends() {
  const { t } = useTranslation()
  const { community, membersReady } = useCommunity()
  const [people, setPeople] = useState<{ friends: Person[]; banned: Set<string> } | 'failed'>()
  const known = useFriendsPresenceKnown()

  const load = useCallback(
    () =>
      Promise.all([
        listFriends(),
        // Without it a banned friend shows; the server still refuses them.
        listBans(community.id).catch(() => []),
        refreshInvited(community.id).catch(() => undefined),
      ])
        .then(([list, bans]) =>
          setPeople({ friends: list.friends, banned: new Set(bans.map((b) => b.user.id)) }),
        )
        .catch(() => setPeople('failed')),
    [community.id],
  )
  useEffect(() => void load(), [load])

  if (people === 'failed') return <LoadFailed again={() => void load()} />
  if (!people || !known || !membersReady) return <Skeleton kind="people" rows={3} />
  if (people.friends.length === 0)
    return <p className="muted">{t('communities.noFriendsToInvite')}</p>
  return <Rows friends={people.friends.filter((p) => !people.banned.has(p.id))} />
}

function Rows({ friends }: { friends: Person[] }) {
  const { t } = useTranslation()
  const { community, members } = useCommunity()
  const presence = useFriendsPresence()
  const invited = useInvited(community.id)
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState<string>()
  const [told, setTold] = useState('')
  // The list as the window opened. One press invites, so nobody may slide
  // under the pointer when a friend comes online or joins meanwhile.
  const [shown] = useState(() => {
    const inside = new Set(members.map((m) => m.user_id))
    const away = (p: Person) => Number(!presence.has(p.id))
    return friends
      .filter((p) => !inside.has(p.id))
      .sort((a, b) => away(a) - away(b) || a.display_name.localeCompare(b.display_name))
  })
  const inside = useMemo(() => new Set(members.map((m) => m.user_id)), [members])

  if (shown.length === 0) return <p className="muted">{t('communities.allFriendsAreHere')}</p>

  const q = fold(query.trim())
  const found = q
    ? shown.filter((p) => fold(`${p.display_name} ${p.username ?? ''}`).includes(q))
    : shown

  async function invite(p: Person) {
    setFailed(undefined)
    setTold('')
    try {
      await inviteFriend(community, p.id)
      setTold(t('communities.inviteSentTo', { name: p.display_name }))
    } catch (e) {
      const why = e instanceof ApiError ? e.message : t('communities.couldNotSendTheInvite')
      setFailed(`${p.display_name}: ${why}`)
    }
  }

  return (
    <>
      {shown.length > SEARCH_FROM && (
        <input
          type="search"
          aria-label={t('communities.searchFriends')}
          placeholder={t('communities.searchFriends')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <ul className="invite-friends" aria-label={t('communities.friendsToInvite')}>
        {found.length === 0 && <li className="muted">{t('social.noFriendMatches')}</li>}
        {found.map((p) => {
          const status = presence.get(p.id)?.status ?? 'offline'
          const state = inside.has(p.id) ? 'joined' : invited(p.id)
          const label = {
            joined: t('communities.friendJoined'),
            sent: t('communities.friendInvited'),
            sending: t('communities.sendingInvite'),
            none: t('communities.inviteFriend'),
          }[state ?? 'none']
          return (
            <li key={p.id}>
              <Avatar
                id={p.id}
                name={p.display_name}
                avatar={p.avatar}
                size="small"
                status={status}
              />
              <span className="invite-friend-who" title={p.display_name}>
                <strong>{p.display_name}</strong>
                <span className="muted">
                  {p.username && `@${p.username}`}
                  <span className="visually-hidden">, {statusLabel(status)}</span>
                </span>
              </span>
              {/* Not `disabled`, which would drop the keyboard's place in the list. */}
              <button
                type="button"
                className={state ? 'secondary done' : 'secondary'}
                aria-disabled={state ? true : undefined}
                aria-label={`${label}: ${p.display_name}`}
                onClick={() => {
                  if (!state) void invite(p)
                }}
              >
                {(state === 'sent' || state === 'joined') && <Icon name="check" />}
                {label}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="visually-hidden" role="status">
        {told}
      </p>
      <FormMessage reserve={false} text={failed} />
    </>
  )
}
