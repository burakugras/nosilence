// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { openDirect } from '../api/conversations'
import { ApiError } from '../api/http'
import {
  acceptFriend,
  blockUser,
  listFriends,
  removeFriend,
  requestFriend,
  unblockUser,
  type FriendsList,
  type Person,
} from '../api/social'
import { shownName } from '../communities/channelName'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { useKeptState } from '../data/useKeptState'
import { GameLine } from '../games/GameViews'
import { useUserEvents } from '../gateway/userLive'
import { joinVoiceChannel } from '../home/joinVoice'
import { useFriendsActivity, type FriendVoice } from '../presence/friendsActivity'
import {
  useFriendsPresence,
  useFriendsPresenceKnown,
  type FriendPresence,
} from '../presence/friendsPresence'
import { liveStatusText, statusLabel, type Status } from '../presence/status'
import { navigate } from '../router'
import { Avatar, FigureArt } from '../ui/Avatar'
import { figureFor } from '../ui/colors'
import { confirmAction } from '../ui/confirm'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { useLook } from '../ui/looks'
import { Popover } from '../ui/Popover'
import { Skeleton } from '../ui/Skeleton'
import { channelOf, useCall } from '../voice/call'
import { AddFriend } from './AddFriend'

type Act = (action: () => Promise<unknown>) => Promise<boolean>

const RANK: Record<Status, number> = { online: 0, dnd: 1, idle: 2, offline: 3 }

/**
 * Friends (ADR 0015, 0168), people first: requests to answer on top, a card
 * in their own pattern for each friend who is around (those in a voice room
 * first, with Join), the others in quiet rows. Adding by username opens from
 * its button; requests sent and blocked people are at the end.
 */
export function FriendsPage({
  username: own,
  join = joinVoiceChannel,
}: {
  username?: string | null
  join?: typeof joinVoiceChannel
}) {
  const { t } = useTranslation()
  const [list, setList] = useKeptState<FriendsList>('friends')
  // One line for the last result, kept until the next one replaces it.
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const setError = (text: string) => setNotice({ text, kind: 'error' })
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [joining, setJoining] = useState<string>()
  const presence = useFriendsPresence()
  // Else everyone would show as offline first, and then move.
  const known = useFriendsPresenceKnown()
  const activity = useFriendsActivity()

  const load = useCallback(() => {
    listFriends()
      .then(setList)
      .catch(() => setNotice({ text: t('social.couldNotLoadYourFriends'), kind: 'error' }))
  }, [t, setList])
  useEffect(load, [load])
  useUserEvents((event) => {
    if (event === 'friends_changed' || event === 'joined') load()
  })

  /** Runs an action; its result (a line to show, or nothing) replaces the last one. */
  const act: Act = async (action) => {
    try {
      const done = await action()
      setNotice(typeof done === 'string' ? { text: done, kind: 'info' } : undefined)
      load()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('social.somethingWentWrongPleaseTry'))
      return false
    }
  }

  async function add(name: string) {
    if (!name) setError(t('social.typeAUsername'))
    else if (own && name.toLowerCase() === own.toLowerCase())
      setError(t('social.thatIsYourOwnUsername'))
    else
      return act(async () =>
        (await requestFriend({ username: name })) === 'accepted'
          ? t('social.youAndAreNowFriends', { name })
          : t('social.requestSentTo', { name }),
      )
    return false
  }

  const message = (p: Person) =>
    void act(async () => navigate(`/messages/${await openDirect(p.id)}`))

  async function joinRoom(p: Person, voice: FriendVoice) {
    setJoining(p.id)
    setNotice(undefined)
    try {
      await join(voice.community_id, voice.channel_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('home.couldNotJoinTheChannel'))
    } finally {
      setJoining(undefined)
    }
  }

  const friends = list?.friends ?? []
  // Nobody to look for yet: adding someone is the page, without its button.
  const alone = list !== undefined && friends.length === 0
  const open = alone || adding
  const typed = query.trim().replace(/^@/, '').toLocaleLowerCase()
  const found = friends.filter(
    (p) =>
      p.display_name.toLocaleLowerCase().includes(typed) ||
      (p.username ?? '').toLowerCase().includes(typed),
  )
  const voiceOf = (p: Person) => activity.get(p.id)?.[0]
  const rank = (p: Person) => (voiceOf(p) ? -1 : RANK[presence.get(p.id)?.status ?? 'offline'])
  const around = found
    .filter((p) => presence.has(p.id) || voiceOf(p))
    .sort((a, b) => rank(a) - rank(b) || a.display_name.localeCompare(b.display_name))
  const away = found
    .filter((p) => !around.includes(p))
    .sort((a, b) => a.display_name.localeCompare(b.display_name))

  return (
    <section className="friends-page">
      {!alone && (
        <div className="friends-bar">
          {friends.length > 0 && (
            <div className="friends-find">
              <Icon name="search" />
              <input
                type="search"
                aria-label={t('social.searchYourFriends')}
                placeholder={t('social.searchYourFriends')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          <button
            type="button"
            className="friends-add-button"
            aria-expanded={open}
            aria-controls="friend-add"
            onClick={() => setAdding(!open)}
          >
            <Icon name="plus" />
            {t('social.addAFriend2')}
          </button>
        </div>
      )}
      {open && <AddFriend id="friend-add" own={own} onAdd={add} />}
      <FormMessage text={notice?.text} kind={notice?.kind} reserve={open} />

      {list === undefined || (friends.length > 0 && !known) ? (
        <Skeleton kind="people" rows={4} className="friends-loading" />
      ) : (
        <>
          {list.incoming.length > 0 && (
            <ul className="friend-requests" aria-label={t('social.requestsToYou')}>
              {list.incoming.map((p) => (
                <li key={p.id}>
                  <Avatar id={p.id} name={p.display_name} avatar={p.avatar} size="large" />
                  <span className="friend-words">
                    <strong>{t('social.wantsToBeFriends', { name: p.display_name })}</strong>
                    {p.username && <span>@{p.username}</span>}
                  </span>
                  <span className="friend-tools">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void act(() => removeFriend(p.id))}
                    >
                      {t('social.decline')}
                    </button>
                    <button type="button" onClick={() => void act(() => acceptFriend(p.id))}>
                      {t('social.accept')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {friends.length === 0 ? (
            <EmptyState>
              <p className="muted">{t('social.noFriendsYetAddSomeone')}</p>
            </EmptyState>
          ) : found.length === 0 ? (
            <p className="muted friends-none" role="status">
              {t('social.noFriendMatches')}
            </p>
          ) : (
            <>
              {around.length > 0 ? (
                <Group title={t('home.aroundNow')} count={around.length}>
                  <ul className="friend-cards friend-rows" aria-label={t('home.aroundNow')}>
                    {around.map((p) => (
                      <FriendCard
                        key={p.id}
                        person={p}
                        live={presence.get(p.id)}
                        voice={voiceOf(p)}
                        busy={joining !== undefined}
                        joining={joining === p.id}
                        onJoin={(voice) => void joinRoom(p, voice)}
                        onMessage={() => message(p)}
                        act={act}
                      />
                    ))}
                  </ul>
                </Group>
              ) : (
                !typed && <p className="muted friends-none">{t('social.noneOfYourFriendsIs')}</p>
              )}
              {away.length > 0 && (
                <Group title={statusLabel('offline')} count={away.length}>
                  <People label={statusLabel('offline')} people={away} offline>
                    {(p) => (
                      <>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={t('home.messageTo', { name: p.display_name })}
                          title={t('social.message')}
                          onClick={() => message(p)}
                        >
                          <Icon name="chat" />
                        </button>
                        <FriendMenu person={p} act={act} />
                      </>
                    )}
                  </People>
                </Group>
              )}
            </>
          )}
          {list.outgoing.length > 0 && (
            <Group title={t('social.yourRequests')} count={list.outgoing.length}>
              <People label={t('social.yourRequests')} people={list.outgoing}>
                {(p) => (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void act(() => removeFriend(p.id))}
                  >
                    {t('social.cancel')}
                  </button>
                )}
              </People>
            </Group>
          )}
          {list.blocked.length > 0 && (
            <details className="friends-blocked">
              <summary>
                {t('social.blocked')} <span className="home-count">{list.blocked.length}</span>
              </summary>
              <People label={t('social.blocked')} people={list.blocked}>
                {(p) => (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void act(() => unblockUser(p.id))}
                  >
                    {t('social.unblock')}
                  </button>
                )}
              </People>
            </details>
          )}
        </>
      )}
    </section>
  )
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="home-block">
      <h3>
        {title}
        <span className="home-count">{count}</span>
      </h3>
      {children}
    </section>
  )
}

/** A friend who is around: their picture as a poster, and what they are doing. */
function FriendCard({
  person: p,
  live,
  voice,
  busy,
  joining,
  onJoin,
  onMessage,
  act,
}: {
  person: Person
  /** Missing for a friend who is only seen in a voice room. */
  live?: FriendPresence
  voice?: FriendVoice
  busy: boolean
  joining: boolean
  onJoin: (voice: FriendVoice) => void
  onMessage: () => void
  act: Act
}) {
  const { t } = useTranslation()
  const look = useLook(p.id)
  const here = channelOf(useCall())?.id
  const status = live?.status ?? 'online'
  const text = live ? liveStatusText(live.status_text, live.status_expires_at) : null
  const room = voice && `${shownName(voice.channel_name)} · ${voice.community_name}`
  return (
    <li className="friend-card">
      <div className="friend-art" style={{ background: figureFor(p.id, look).bg }}>
        {p.avatar ? (
          <Avatar id={p.id} name={p.display_name} avatar={p.avatar} />
        ) : (
          <FigureArt id={p.id} />
        )}
        <FriendMenu person={p} act={act} />
      </div>
      <div className="friend-body">
        <strong title={p.display_name}>{p.display_name}</strong>
        {p.username && <span className="person-handle">@{p.username}</span>}
        <span className="friend-doing">
          {voice ? (
            <Link
              to={`/c/${voice.community_id}/${voice.channel_id}`}
              className="in-voice"
              title={room}
            >
              <Icon name={voice.live ? 'screen' : 'speaker'} />
              <span>{room}</span>
            </Link>
          ) : live?.game ? (
            <GameLine game={live.game} />
          ) : (
            <>
              <span className={`friend-dot ${status}`} aria-hidden="true" />
              <span title={text ?? undefined}>{text ?? statusLabel(status)}</span>
              {text && <span className="visually-hidden">, {statusLabel(status)}</span>}
            </>
          )}
        </span>
        <span className="friend-tools">
          {voice && here !== voice.channel_id ? (
            <>
              <button type="button" disabled={busy} onClick={() => onJoin(voice)}>
                {joining ? t('home.joining') : t('home.join')}
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={t('home.messageTo', { name: p.display_name })}
                title={t('social.message')}
                onClick={onMessage}
              >
                <Icon name="chat" />
              </button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={onMessage}>
              {t('social.message')}
            </button>
          )}
        </span>
      </div>
    </li>
  )
}

/** People in quiet rows: friends who are away, requests sent, blocked people. */
function People({
  label,
  people,
  offline = false,
  children,
}: {
  label: string
  people: Person[]
  offline?: boolean
  children: (p: Person) => ReactNode
}) {
  return (
    <ul className={offline ? 'friend-people friend-rows' : 'friend-people'} aria-label={label}>
      {people.map((p) => (
        <li key={p.id}>
          <Avatar
            id={p.id}
            name={p.display_name}
            avatar={p.avatar}
            status={offline ? 'offline' : undefined}
          />
          <span className="friend-words">
            <strong>{p.display_name}</strong>
            {p.username && <span className="person-handle">@{p.username}</span>}
          </span>
          <span className="friend-tools">{children(p)}</span>
        </li>
      ))}
    </ul>
  )
}

/** A friend's rarer actions: remove from friends, block. */
function FriendMenu({ person, act }: { person: Person; act: Act }) {
  const { t } = useTranslation()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = () => setAnchor(null)
  return (
    <>
      <button
        type="button"
        className="icon-button friend-more"
        aria-label={t('social.moreFor', { displayName: person.display_name })}
        title={t('social.more')}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name="more" />
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          label={t('social.menu', { displayName: person.display_name })}
          onClose={close}
          className="menu"
        >
          <button
            type="button"
            onClick={async () => {
              close()
              const text = t('social.removeFromYourFriends', { displayName: person.display_name })
              if (await confirmAction(text, t('social.removeFriend')))
                void act(() => removeFriend(person.id))
            }}
          >
            {t('social.removeFriend')}
          </button>
          <button
            type="button"
            className="danger-item"
            onClick={async () => {
              close()
              const text = t('social.blockYouWillNotGet', { displayName: person.display_name })
              if (await confirmAction(text, t('ui.blockIt'))) void act(() => blockUser(person.id))
            }}
          >
            {t('social.block')}
          </button>
        </Popover>
      )}
    </>
  )
}
