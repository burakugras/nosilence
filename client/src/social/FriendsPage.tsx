// SPDX-License-Identifier: AGPL-3.0-only
import { fold } from '../search/terms'
import { LoadFailed } from '../ui/LoadFailed'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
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
import { Avatar } from '../ui/Avatar'
import { confirmAction } from '../ui/confirm'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { Skeleton } from '../ui/Skeleton'
import { channelOf, useCall } from '../voice/call'
import { AddFriend } from './AddFriend'
import { FriendArt, FriendDetails, JoinButton, type FriendActions } from './FriendSide'

type Act = (action: () => Promise<unknown>) => Promise<boolean>

const RANK: Record<Status, number> = { online: 0, dnd: 1, idle: 2, offline: 3 }

/** Room for the friends and one of them beside, in the page's own pixels. */
const SIDE_FROM = 860
/** Requests shown as cards before the rest fold into one. */
const REQUESTS = 4

/** Whether the page has room for a second column. */
function useSideRoom(ref: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState(true)
  useLayoutEffect(() => {
    const page = ref.current?.closest<HTMLElement>('.main') ?? ref.current
    if (!page || typeof ResizeObserver === 'undefined') return
    const measure = () => setRoom(page.clientWidth >= SIDE_FROM)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(page)
    return () => watch.disconnect()
  }, [ref])
  return room
}

/**
 * Friends (ADR 0015, 0168, 0172): a card for each person: requests to answer
 * first, then the friends who are around (those in a voice room first, with
 * Join); the others are small below. The one chosen shows in full beside
 * them, or over their card where there is no room. Adding by username opens
 * from its button; requests sent and blocked people are at the end.
 */
export function FriendsPage({
  username: own,
  currentUserId = '',
  who,
  join = joinVoiceChannel,
}: {
  username?: string | null
  currentUserId?: string
  /** The friend to show at first (from Home). */
  who?: string
  join?: typeof joinVoiceChannel
}) {
  const { t } = useTranslation()
  const [list, setList] = useKeptState<FriendsList>('friends')
  // Nothing heard yet; a list seen before stays (ADR 0185).
  const [unheard, setUnheard] = useState(false)
  // One line for the last result, kept until the next one replaces it.
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const setError = (text: string) => setNotice({ text, kind: 'error' })
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [joining, setJoining] = useState<string>()
  const [chosen, setChosen] = useState(who)
  // Where there is no room beside: the card the friend opened over.
  const [over, setOver] = useState<HTMLElement>()
  const [allRequests, setAllRequests] = useState(false)
  const page = useRef<HTMLElement>(null)
  const beside = useSideRoom(page)
  const presence = useFriendsPresence()
  // Else everyone would show as offline first, and then move.
  const known = useFriendsPresenceKnown()
  const activity = useFriendsActivity()

  const load = useCallback(() => {
    listFriends()
      .then((l) => {
        setList(l)
        setUnheard(false)
      })
      .catch(() => setUnheard(true))
  }, [setList])
  useEffect(load, [load])
  useUserEvents((event) => {
    if (event === 'friends_changed' || event === 'person_changed' || event === 'joined') load()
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
  const typed = fold(query.trim().replace(/^@/, ''))
  const found = friends.filter(
    (p) => fold(p.display_name).includes(typed) || (p.username ?? '').toLowerCase().includes(typed),
  )
  const voiceOf = (p: Person) => activity.get(p.id)?.[0]
  const rank = (p: Person) => (voiceOf(p) ? -1 : RANK[presence.get(p.id)?.status ?? 'offline'])
  const around = found
    .filter((p) => presence.has(p.id) || voiceOf(p))
    .sort((a, b) => rank(a) - rank(b) || a.display_name.localeCompare(b.display_name))
  const away = found
    .filter((p) => !around.includes(p))
    .sort((a, b) => a.display_name.localeCompare(b.display_name))

  const ready = list !== undefined && (friends.length === 0 || known)
  const incoming = typed ? [] : (list?.incoming ?? [])
  const requests =
    allRequests || incoming.length <= REQUESTS ? incoming : incoming.slice(0, REQUESTS - 1)

  // The first one until someone is chosen. Kept from then on: who comes and
  // goes does not change the friend being looked at.
  const shown = friends.find((p) => p.id === chosen)
  const first = around[0] ?? away[0]
  if (ready && !shown && first && !typed) setChosen(first.id)

  const actions: FriendActions = {
    joining,
    onJoin: (p, voice) => void joinRoom(p, voice),
    onMessage: message,
    onRemove: async (p) => {
      const text = t('social.removeFromYourFriends', { displayName: p.display_name })
      if (!(await confirmAction(text, t('social.removeFriend')))) return
      setOver(undefined)
      void act(() => removeFriend(p.id))
    },
    onBlock: async (p) => {
      const text = t('social.blockYouWillNotGet', { displayName: p.display_name })
      if (!(await confirmAction(text, t('ui.blockIt')))) return
      setOver(undefined)
      void act(() => blockUser(p.id))
    },
  }
  const choose = (p: Person, from: HTMLElement) => {
    setChosen(p.id)
    if (!beside) setOver(from)
  }
  const details = shown && (
    <FriendDetails
      key={shown.id}
      person={shown}
      live={presence.get(shown.id)}
      voice={voiceOf(shown)}
      currentUserId={currentUserId}
      actions={actions}
    />
  )
  // From the start, so nothing moves aside once the friends are here.
  const side = beside && !alone

  return (
    <section className={side ? 'friends-page with-side' : 'friends-page'} ref={page}>
      <div className="friends-main">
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

        {!list && unheard ? (
          <LoadFailed again={load} />
        ) : !ready ? (
          <Skeleton kind="people" rows={4} className="friends-loading" />
        ) : (
          <>
            {incoming.length + around.length > 0 && (
              <Group
                title={around.length > 0 ? t('home.aroundNow') : t('social.requestsToYou')}
                count={around.length || incoming.length}
              >
                <div className="friend-grid">
                  {incoming.length > 0 && (
                    <ul aria-label={t('social.requestsToYou')}>
                      {requests.map((p) => (
                        <RequestCard key={p.id} person={p} act={act} />
                      ))}
                      {requests.length < incoming.length && (
                        <li className="friend-card asking more">
                          <button type="button" onClick={() => setAllRequests(true)}>
                            {t('social.moreRequests', { count: incoming.length - requests.length })}
                          </button>
                        </li>
                      )}
                    </ul>
                  )}
                  {around.length > 0 && (
                    <ul className="friend-rows" aria-label={t('home.aroundNow')}>
                      {around.map((p) => (
                        <FriendCard
                          key={p.id}
                          person={p}
                          live={presence.get(p.id)}
                          voice={voiceOf(p)}
                          chosen={side ? p.id === shown?.id : undefined}
                          onChoose={(from) => choose(p, from)}
                          actions={actions}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </Group>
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
              around.length === 0 &&
              !typed && <p className="muted friends-none">{t('social.noneOfYourFriendsIs')}</p>
            )}
            {away.length > 0 && (
              <Group title={statusLabel('offline')} count={away.length}>
                <ul className="friend-chips friend-rows" aria-label={statusLabel('offline')}>
                  {away.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-pressed={side ? p.id === shown?.id : undefined}
                        aria-haspopup={side ? undefined : 'dialog'}
                        title={p.username ? `@${p.username}` : undefined}
                        onClick={(e) => choose(p, e.currentTarget)}
                      >
                        <Avatar
                          id={p.id}
                          name={p.display_name}
                          avatar={p.avatar}
                          status="offline"
                        />
                        <span>{p.display_name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Group>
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
      </div>
      {side ? (
        <aside className="friend-side" aria-label={shown?.display_name ?? t('social.friends')}>
          <div>{ready && details}</div>
        </aside>
      ) : (
        over &&
        shown && (
          <Popover
            anchor={over}
            label={shown.display_name}
            onClose={() => setOver(undefined)}
            className="friend-over"
          >
            {details}
          </Popover>
        )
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

/** Someone who wants to be friends, as a card among the friends (ADR 0172). */
function RequestCard({ person: p, act }: { person: Person; act: Act }) {
  const { t } = useTranslation()
  return (
    <li className="friend-card asking">
      <FriendArt person={p} />
      <div className="friend-body">
        <strong title={p.display_name}>{p.display_name}</strong>
        {p.username && (
          <span className="person-handle" title={`@${p.username}`}>
            @{p.username}
          </span>
        )}
        <span className="friend-doing">
          <span>{t('social.wantsToBeYourFriend')}</span>
        </span>
        <span className="friend-tools">
          <button type="button" onClick={() => void act(() => acceptFriend(p.id))}>
            {t('social.accept')}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('social.decline')}
            title={t('social.decline')}
            onClick={() => void act(() => removeFriend(p.id))}
          >
            <Icon name="close" />
          </button>
        </span>
      </div>
    </li>
  )
}

/** A friend who is around: their picture as a poster, and what they are doing. */
function FriendCard({
  person: p,
  live,
  voice,
  chosen,
  onChoose,
  actions,
}: {
  person: Person
  /** Missing for a friend who is only seen in a voice room. */
  live?: FriendPresence
  voice?: FriendVoice
  /** Shown in full beside; undefined where that opens over the card. */
  chosen?: boolean
  onChoose: (from: HTMLElement) => void
  actions: FriendActions
}) {
  const { t } = useTranslation()
  const here = channelOf(useCall())?.id
  const status = live?.status ?? 'online'
  const text = live ? liveStatusText(live.status_text, live.status_expires_at) : null
  const room = voice && `${shownName(voice.channel_name)} · ${voice.community_name}`
  const name = useRef<HTMLButtonElement>(null)
  return (
    <li
      className={chosen ? 'friend-card chosen' : 'friend-card'}
      // The whole card, for the pointer; the keyboard has the name's button.
      onClick={(e) => {
        if (!(e.target as Element).closest('a, button') && name.current) onChoose(name.current)
      }}
    >
      <FriendArt person={p} />
      <div className="friend-body">
        <button
          type="button"
          ref={name}
          className="friend-name"
          title={p.display_name}
          aria-pressed={chosen}
          aria-haspopup={chosen === undefined ? 'dialog' : undefined}
          onClick={(e) => onChoose(e.currentTarget)}
        >
          {p.display_name}
        </button>
        {p.username && (
          <span className="person-handle" title={`@${p.username}`}>
            @{p.username}
          </span>
        )}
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
              <JoinButton
                person={p}
                voice={voice}
                joining={actions.joining}
                onJoin={actions.onJoin}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={t('home.messageTo', { name: p.display_name })}
                title={t('social.message')}
                onClick={() => actions.onMessage(p)}
              >
                <Icon name="chat" />
              </button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={() => actions.onMessage(p)}>
              {t('social.message')}
            </button>
          )}
        </span>
      </div>
    </li>
  )
}

/** People in quiet rows: requests sent, blocked people. */
function People({
  label,
  people,
  children,
}: {
  label: string
  people: Person[]
  children: (p: Person) => ReactNode
}) {
  return (
    <ul className="friend-people" aria-label={label}>
      {people.map((p) => (
        <li key={p.id}>
          <Avatar id={p.id} name={p.display_name} avatar={p.avatar} />
          <span className="friend-words">
            <strong title={p.display_name}>{p.display_name}</strong>
            {p.username && (
              <span className="person-handle" title={`@${p.username}`}>
                @{p.username}
              </span>
            )}
          </span>
          <span className="friend-tools">{children(p)}</span>
        </li>
      ))}
    </ul>
  )
}
