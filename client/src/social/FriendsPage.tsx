// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { toast } from '../ui/toasts'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { useFriendsPresence } from '../presence/friendsPresence'
import { liveStatusText, statusLabel } from '../presence/status'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { PatternBand } from '../ui/PatternBand'
import { patternColours } from '../ui/colors'
import { Popover } from '../ui/Popover'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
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
import { Field, FormMessage } from '../components/Field'
import { useUserEvents } from '../gateway/userLive'
import { navigate } from '../router'
import { confirmAction } from '../ui/confirm'
import { useKeptState } from '../data/useKeptState'
import { GameLine } from '../games/GameViews'

type Tab = 'online' | 'all' | 'pending' | 'blocked'

/**
 * Friends, requests both ways, adding by username, blocking (ADR 0015), in
 * tabs (ADR 0047): online, all, pending (with how many ask the user) and
 * blocked.
 */
export function FriendsPage({ username: own }: { username?: string | null }) {
  const { t } = useTranslation()
  const [list, setList] = useKeptState<FriendsList>('friends')
  const [username, setUsername] = useState('')
  // One line for the last result, kept until the next one replaces it.
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const setError = (text: string) => setNotice({ text, kind: 'error' })
  // A request just sent: the tabs show Pending, where it is (ADR 0106).
  const [show, setShow] = useState<{ tab: Tab; at: number }>()

  const load = useCallback(() => {
    listFriends()
      .then(setList)
      .catch(() => setError(t('social.couldNotLoadYourFriends')))
  }, [t, setList])
  useEffect(load, [load])
  useUserEvents((event) => {
    if (event === 'friends_changed' || event === 'joined') load()
  })

  /** Runs an action; its result (a line to show, or nothing) replaces the last one. */
  async function act(action: () => Promise<unknown>) {
    try {
      const done = await action()
      setNotice(typeof done === 'string' ? { text: done, kind: 'info' } : undefined)
      load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('social.somethingWentWrongPleaseTry'))
    }
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const name = username.trim().replace(/^@/, '')
    if (!name) return setError(t('social.typeAUsername'))
    if (own && name.toLowerCase() === own.toLowerCase())
      return setError(t('social.thatIsYourOwnUsername'))
    void act(async () => {
      const result = await requestFriend({ username: name })
      setUsername('')
      if (result === 'accepted') return t('social.youAndAreNowFriends', { name })
      setShow({ tab: 'pending', at: Date.now() })
      return t('social.requestSentTo', { name })
    })
  }

  const message = (p: Person) =>
    void act(async () => navigate(`/messages/${await openDirect(p.id)}`))

  return (
    <section className="friends-page">
      <div
        className="friends-band"
        aria-hidden="true"
        style={patternColours((list?.friends ?? []).map((f) => f.id))}
      >
        <PatternBand tiled />
      </div>
      <form className="stack-form" onSubmit={add} noValidate aria-label={t('social.addAFriend2')}>
        <Field
          label={t('social.addAFriendByUsername')}
          placeholder={t('social.username2')}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button type="submit">{t('social.sendRequest')}</button>
      </form>
      {own && <ShareUsername username={own} friends={list?.friends ?? []} />}
      <FormMessage text={notice?.text} kind={notice?.kind} />

      {list === undefined ? (
        <Skeleton kind="people" rows={4} className="friends-loading" />
      ) : (
        <FriendTabs list={list} act={act} message={message} show={show} />
      )}
    </section>
  )
}

/**
 * The user's own @username to pass on (ADR 0068), under a few of their
 * friends' pictures: what fills the room beside a short list.
 */
function ShareUsername({ username, friends }: { username: string; friends: Person[] }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  // Friends' pictures, or made-up ones while there are none yet.
  const faces = friends.length
    ? friends.slice(0, 5).map((p) => ({ id: p.id, avatar: p.avatar }))
    : ['ada', 'nil', 'eren', 'mia', 'deniz'].map((id) => ({ id, avatar: null }))
  return (
    <aside className="friends-share" aria-labelledby="friends-share-title">
      <div className="friends-share-faces" aria-hidden="true">
        {faces.map((f) => (
          <Avatar key={f.id} id={f.id} name="" avatar={f.avatar} size="large" />
        ))}
      </div>
      <button
        type="button"
        className="secondary"
        title={t('social.friendsAddYouWithThis')}
        onClick={() =>
          void navigator.clipboard?.writeText(`@${username}`).then(() => {
            setCopied(true)
            toast(t('social.usernameCopied'))
          })
        }
      >
        {copied ? t('social.copied') : t('social.copy')}
      </button>
      <h2 id="friends-share-title">{t('social.yourUsername')}</h2>
      {/* A long name is set smaller, so it stays on one line (ADR 0106). */}
      <p
        className={
          'friends-share-name' +
          (username.length > 22 ? ' longest' : username.length > 15 ? ' long' : '')
        }
      >
        @{username}
      </p>
    </aside>
  )
}

function FriendTabs({
  list,
  act,
  message,
  show,
}: {
  list: FriendsList
  act: (action: () => Promise<unknown>) => Promise<void>
  message: (p: Person) => void
  /** A tab to turn to, once per `at`. */
  show?: { tab: Tab; at: number }
}) {
  const { t } = useTranslation()
  const presence = useFriendsPresence()
  // Requests waiting: the page opens on them.
  const [tab, setTab] = useState<Tab>(() => (list.incoming.length > 0 ? 'pending' : 'online'))
  const [shown, setShown] = useState(show?.at)
  if (show && show.at !== shown) {
    setShown(show.at)
    setTab(show.tab)
  }
  const online = list.friends.filter((p) => presence.has(p.id))
  const pending = list.incoming.length + list.outgoing.length
  const tabs: { id: Tab; label: string; count?: number; badge?: number }[] = [
    { id: 'online', label: t('social.online'), count: online.length },
    { id: 'all', label: t('social.all'), count: list.friends.length },
    { id: 'pending', label: t('social.pending'), count: pending, badge: list.incoming.length },
    { id: 'blocked', label: t('social.blocked'), count: list.blocked.length },
  ]

  // Message in front; removing and blocking, rarer and harder to undo, in a
  // menu (ADR 0075).
  const friendActions = (p: Person) => (
    <>
      <button type="button" onClick={() => message(p)}>
        {t('social.message')}
      </button>
      <FriendMenu person={p} act={act} />
    </>
  )

  return (
    <>
      <div className="friend-tabs" role="tablist" aria-label={t('social.friends')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`friends-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="friends-panel"
            aria-label={
              item.badge
                ? t('social.tabRequests', { label: item.label, count: item.badge })
                : undefined
            }
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.badge ? (
              <span className="unread-count" aria-hidden="true">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            ) : (
              item.count !== undefined &&
              item.count > 0 && <span className="tab-count">{item.count}</span>
            )}
          </button>
        ))}
      </div>
      <div id="friends-panel" role="tabpanel" aria-labelledby={`friends-tab-${tab}`}>
        {tab === 'online' &&
          (online.length > 0 ? (
            <People
              title={t('social.online2', { length: online.length })}
              heading={false}
              people={online}
              withStatus
            >
              {friendActions}
            </People>
          ) : (
            <EmptyState>
              <p className="muted">
                {list.friends.length === 0
                  ? t('social.noFriendsYetAddSomeone')
                  : t('social.noneOfYourFriendsIs')}
              </p>
            </EmptyState>
          ))}
        {tab === 'all' &&
          (list.friends.length > 0 ? (
            <People
              title={t('social.friends2', { length: list.friends.length })}
              heading={false}
              people={[...list.friends].sort(
                (a, b) => Number(presence.has(b.id)) - Number(presence.has(a.id)),
              )}
              withStatus
            >
              {friendActions}
            </People>
          ) : (
            <EmptyState>
              <p className="muted">{t('social.noFriendsYetAddSomeone')}</p>
            </EmptyState>
          ))}
        {tab === 'pending' && (
          <>
            {list.incoming.length > 0 && (
              <People title={t('social.requestsToYou')} people={list.incoming}>
                {(p) => (
                  <>
                    <button type="button" onClick={() => void act(() => acceptFriend(p.id))}>
                      {t('social.accept')}
                    </button>{' '}
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void act(() => removeFriend(p.id))}
                    >
                      {t('social.decline')}
                    </button>
                  </>
                )}
              </People>
            )}
            {list.outgoing.length > 0 && (
              <People title={t('social.yourRequests')} people={list.outgoing}>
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
            )}
            {pending === 0 && (
              <EmptyState>
                <p className="muted">{t('social.noRequestsWaiting')}</p>
              </EmptyState>
            )}
          </>
        )}
        {tab === 'blocked' &&
          (list.blocked.length > 0 ? (
            <People title={t('social.blocked')} heading={false} people={list.blocked}>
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
          ) : (
            <EmptyState>
              <p className="muted">{t('social.nobodyIsBlocked')}</p>
            </EmptyState>
          ))}
      </div>
    </>
  )
}

function People({
  title,
  heading = true,
  people,
  withStatus = false,
  children,
}: {
  title: string
  /** A tab with one list: the tab names it, so no heading repeats it; the
   *  list keeps the name for screen readers (ADR 0145). Pending has two. */
  heading?: boolean
  people: Person[]
  /** Friends: their status, live (ADR 0018). */
  withStatus?: boolean
  children: (p: Person) => React.ReactNode
}) {
  const presence = useFriendsPresence()
  return (
    <>
      {heading && <h3>{title}</h3>}
      <ul className="plain-list friend-rows" aria-label={title}>
        {people.map((p) => {
          const live = withStatus ? presence.get(p.id) : undefined
          const status = withStatus ? (live?.status ?? 'offline') : undefined
          const text = live ? liveStatusText(live.status_text, live.status_expires_at) : null
          return (
            <li key={p.id}>
              <span className="person">
                <Avatar id={p.id} name={p.display_name} avatar={p.avatar} status={status} />
                <span className="person-name">
                  <span>
                    {p.display_name}
                    {p.username && <span className="person-handle"> @{p.username}</span>}
                  </span>
                  {live?.game ? (
                    <GameLine game={live.game} />
                  ) : (
                    status && (
                      <span className="status-text">
                        {statusLabel(status)}
                        {text && ` · ${text}`}
                      </span>
                    )
                  )}
                </span>
              </span>
              <span>{children(p)}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** A friend's rarer actions: remove from friends, block. */
function FriendMenu({
  person,
  act,
}: {
  person: Person
  act: (action: () => Promise<unknown>) => Promise<void>
}) {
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
