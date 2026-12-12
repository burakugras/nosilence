// SPDX-License-Identifier: AGPL-3.0-only
import { toast } from '../ui/toasts'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { useFriendsPresence } from '../presence/friendsPresence'
import { liveStatusText, STATUS_LABEL } from '../presence/status'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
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

type Tab = 'online' | 'all' | 'pending' | 'blocked'

/**
 * Friends, requests both ways, adding by username, blocking (ADR 0015), in
 * tabs (ADR 0047): online, all, pending (with how many ask the user) and
 * blocked.
 */
export function FriendsPage({ username: own }: { username?: string | null }) {
  const [list, setList] = useState<FriendsList>()
  const [username, setUsername] = useState('')
  // One line for the last result, kept until the next one replaces it.
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const setError = (text: string) => setNotice({ text, kind: 'error' })

  const load = useCallback(() => {
    listFriends()
      .then(setList)
      .catch(() => setError('Could not load your friends.'))
  }, [])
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
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const name = username.trim().replace(/^@/, '')
    if (!name) return setError('Type a username.')
    void act(async () => {
      const result = await requestFriend({ username: name })
      setUsername('')
      return result === 'accepted' ? `You and @${name} are now friends.` : 'Request sent.'
    })
  }

  const message = (p: Person) =>
    void act(async () => navigate(`/messages/${await openDirect(p.id)}`))

  return (
    <section className="friends-page">
      <form className="stack-form" onSubmit={add} noValidate aria-label="Add a friend">
        <Field
          label="Add a friend by username"
          placeholder="@username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button type="submit">Send request</button>
      </form>
      {own && <ShareUsername username={own} friends={list?.friends ?? []} />}
      <FormMessage text={notice?.text} kind={notice?.kind} />

      {list === undefined ? (
        <Skeleton kind="people" rows={4} className="friends-loading" />
      ) : (
        <FriendTabs list={list} act={act} message={message} />
      )}
    </section>
  )
}

/**
 * The user's own @username to pass on (ADR 0068), under a few of their
 * friends' pictures: what fills the room beside a short list.
 */
function ShareUsername({ username, friends }: { username: string; friends: Person[] }) {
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
        title="Friends add you with this name"
        onClick={() =>
          void navigator.clipboard?.writeText(`@${username}`).then(() => {
            setCopied(true)
            toast('Username copied')
          })
        }
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <h2 id="friends-share-title">Your username</h2>
      <p className="friends-share-name">@{username}</p>
    </aside>
  )
}

function FriendTabs({
  list,
  act,
  message,
}: {
  list: FriendsList
  act: (action: () => Promise<unknown>) => Promise<void>
  message: (p: Person) => void
}) {
  const presence = useFriendsPresence()
  // Requests waiting: the page opens on them.
  const [tab, setTab] = useState<Tab>(() => (list.incoming.length > 0 ? 'pending' : 'online'))
  const online = list.friends.filter((p) => presence.has(p.id))
  const pending = list.incoming.length + list.outgoing.length
  const tabs: { id: Tab; label: string; count?: number; badge?: number }[] = [
    { id: 'online', label: 'Online', count: online.length },
    { id: 'all', label: 'All', count: list.friends.length },
    { id: 'pending', label: 'Pending', count: pending, badge: list.incoming.length },
    { id: 'blocked', label: 'Blocked', count: list.blocked.length },
  ]

  // Message in front; removing and blocking, rarer and harder to undo, in a
  // menu (ADR 0075).
  const friendActions = (p: Person) => (
    <>
      <button type="button" onClick={() => message(p)}>
        Message
      </button>
      <FriendMenu person={p} act={act} />
    </>
  )

  return (
    <>
      <div className="friend-tabs" role="tablist" aria-label="Friends">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`friends-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="friends-panel"
            aria-label={
              t.badge
                ? `${t.label}, ${t.badge} ${t.badge === 1 ? 'request' : 'requests'}`
                : undefined
            }
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.badge ? (
              <span className="unread-count" aria-hidden="true">
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            ) : (
              t.count !== undefined && t.count > 0 && <span className="tab-count">{t.count}</span>
            )}
          </button>
        ))}
      </div>
      <div id="friends-panel" role="tabpanel" aria-labelledby={`friends-tab-${tab}`}>
        {tab === 'online' &&
          (online.length > 0 ? (
            <People title={`Online — ${online.length}`} people={online} withStatus>
              {friendActions}
            </People>
          ) : (
            <EmptyState>
              <p className="muted">
                {list.friends.length === 0
                  ? 'No friends yet. Add someone by their username.'
                  : 'None of your friends is online right now.'}
              </p>
            </EmptyState>
          ))}
        {tab === 'all' &&
          (list.friends.length > 0 ? (
            <People
              title={`Friends — ${list.friends.length}`}
              people={[...list.friends].sort(
                (a, b) => Number(presence.has(b.id)) - Number(presence.has(a.id)),
              )}
              withStatus
            >
              {friendActions}
            </People>
          ) : (
            <EmptyState>
              <p className="muted">No friends yet. Add someone by their username.</p>
            </EmptyState>
          ))}
        {tab === 'pending' && (
          <>
            {list.incoming.length > 0 && (
              <People title="Requests to you" people={list.incoming}>
                {(p) => (
                  <>
                    <button type="button" onClick={() => void act(() => acceptFriend(p.id))}>
                      Accept
                    </button>{' '}
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void act(() => removeFriend(p.id))}
                    >
                      Decline
                    </button>
                  </>
                )}
              </People>
            )}
            {list.outgoing.length > 0 && (
              <People title="Your requests" people={list.outgoing}>
                {(p) => (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void act(() => removeFriend(p.id))}
                  >
                    Cancel
                  </button>
                )}
              </People>
            )}
            {pending === 0 && (
              <EmptyState>
                <p className="muted">No requests waiting.</p>
              </EmptyState>
            )}
          </>
        )}
        {tab === 'blocked' &&
          (list.blocked.length > 0 ? (
            <People title="Blocked" people={list.blocked}>
              {(p) => (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void act(() => unblockUser(p.id))}
                >
                  Unblock
                </button>
              )}
            </People>
          ) : (
            <p className="muted">Nobody is blocked.</p>
          ))}
      </div>
    </>
  )
}

function People({
  title,
  people,
  withStatus = false,
  children,
}: {
  title: string
  people: Person[]
  /** Friends: their status, live (ADR 0018). */
  withStatus?: boolean
  children: (p: Person) => React.ReactNode
}) {
  const presence = useFriendsPresence()
  return (
    <>
      <h3>{title}</h3>
      <ul className="plain-list" aria-label={title}>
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
                  {status && (
                    <span className="status-text">
                      {STATUS_LABEL[status]}
                      {text && ` · ${text}`}
                    </span>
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
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = () => setAnchor(null)
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label={`More for ${person.display_name}`}
        title="More"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name="more" />
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          label={`${person.display_name} menu`}
          onClose={close}
          className="menu"
        >
          <button
            type="button"
            onClick={() => {
              close()
              if (window.confirm(`Remove ${person.display_name} from your friends?`))
                void act(() => removeFriend(person.id))
            }}
          >
            Remove friend
          </button>
          <button
            type="button"
            className="danger-item"
            onClick={() => {
              close()
              if (
                window.confirm(
                  `Block ${person.display_name}? You will not get messages or friend requests from them, and they are not told.`,
                )
              )
                void act(() => blockUser(person.id))
            }}
          >
            Block
          </button>
        </Popover>
      )}
    </>
  )
}
