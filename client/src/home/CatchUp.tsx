// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Home (ADR 0056): Catch up. A welcome over the pattern band, filters, and a
 * card per place with something new: its newest message (opened on this
 * device), Open or Join, and Mark read. Friends online and quick links on the
 * side.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { listConversations } from '../api/conversations'
import { listUpcomingEvents, type UpcomingEvent } from '../api/events'
import { listPlaces, type Places } from '../api/places'
import { listFriends, type Person } from '../api/social'
import { refreshCommunities } from '../communities/communityList'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { useUserEvents } from '../gateway/userLive'
import { channelApi, conversationMessages } from '../keys/sealedMessages'
import { useFriendsPresence } from '../presence/friendsPresence'
import { activeChannels, useFriendsActivity } from '../presence/friendsActivity'
import { setSavedOpen } from '../saved/savedStore'
import {
  conversationTitle,
  refreshConversations,
  useConversations,
} from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { setSwitcherOpen } from '../switcher/switcherStore'
import { Avatar } from '../ui/Avatar'
import { EmptyState } from '../ui/EmptyState'
import { PatternBand } from '../ui/PatternBand'
import {
  catchUpGroups,
  FILTERS,
  summary,
  type Filter,
  type Group,
  type Source,
} from './catchUpGroups'
import { joinVoiceChannel } from './joinVoice'
import { awayFor } from './lastSeen'

/** Places whose newest message is shown (the rest show their count). */
const PREVIEWS = 6

type Preview = { id: string; who: string; text: string }

const apiFor = (s: Source) =>
  s.kind === 'channel'
    ? { api: channelApi(s.communityId, s.channelId), where: s.channelId }
    : { api: conversationMessages(s.conversationId), where: s.conversationId }

/** The newest message of a place, opened here. */
async function newest(source: Source): Promise<Preview | null> {
  const { api, where } = apiFor(source)
  const page = await api.list(where)
  const m = page.messages[page.messages.length - 1]
  if (!m) return null
  const text = m.locked
    ? 'An encrypted message: its key has not reached this device yet.'
    : m.text.trim() || (m.attachments?.length ? 'Sent a file' : '…')
  return { id: m.id, who: m.author?.display_name ?? 'Deleted user', text: text.slice(0, 160) }
}

export function CatchUp({
  currentUserId,
  name,
  join = joinVoiceChannel,
}: {
  currentUserId: string
  name: string
  join?: typeof joinVoiceChannel
}) {
  const [places, setPlaces] = useState<Places>()
  const [events, setEvents] = useState<UpcomingEvent[]>()
  const [friends, setFriends] = useState<Person[]>()
  const [filter, setFilter] = useState<Filter>('all')
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const [previews, setPreviews] = useState<Record<string, Preview | null>>({})
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const conversations = useConversations()
  const voice = activeChannels(useFriendsActivity())
  const presence = useFriendsPresence()
  const requests = useFriendRequests()

  const reload = () => {
    listPlaces()
      .then(setPlaces)
      .catch(() => setError('Could not load what is new.'))
    listUpcomingEvents()
      .then(setEvents)
      .catch(() => setEvents([]))
  }
  useEffect(() => {
    reload()
    listFriends()
      .then((f) => setFriends(f.friends))
      .catch(() => setFriends([]))
  }, [])
  // Something new arrived: count it again (a little later, once).
  const soon = useRef<number>(undefined)
  useUserEvents((event) => {
    if (event !== 'notify' && event !== 'dm_created' && event !== 'event_started') return
    window.clearTimeout(soon.current)
    soon.current = window.setTimeout(reload, 800)
  })
  useEffect(() => () => window.clearTimeout(soon.current), [])

  const groups = useMemo(
    () =>
      catchUpGroups({
        places,
        conversations,
        voice,
        events,
        currentUserId,
        title: (c) => conversationTitle(c, currentUserId),
        dismissed,
      }),
    [places, conversations, voice, events, currentUserId, dismissed],
  )
  const shown = groups.filter((g) => filter === 'all' || g.filter === filter)

  // The newest message of the first places with messages, opened here.
  const previewKey = (g: Group) => `${g.key}:${g.count}`
  const wanted = groups
    .filter((g) => g.source)
    .slice(0, PREVIEWS)
    .map(previewKey)
    .join(' ')
  useEffect(() => {
    let active = true
    for (const g of groups.filter((x) => x.source).slice(0, PREVIEWS)) {
      const key = previewKey(g)
      if (key in previews) continue
      newest(g.source!)
        .then((p) => active && setPreviews((all) => ({ ...all, [key]: p })))
        .catch(() => active && setPreviews((all) => ({ ...all, [key]: null })))
    }
    return () => {
      active = false
    }
    // Only when the places change, not on every preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted])

  async function markRead(g: Group) {
    if (!g.source) return setDismissed((d) => new Set(d).add(g.key))
    setBusy(g.key)
    setError(undefined)
    try {
      // The newest message now, not the one the card showed.
      const latest = await newest(g.source)
      if (latest) {
        const { api, where } = apiFor(g.source)
        await api.markRead(where, latest.id)
      }
      setDismissed((d) => new Set(d).add(g.key))
      if (g.source.kind === 'conversation') void refreshConversations(listConversations)
      else void refreshCommunities()
    } catch {
      setError('Could not mark it read.')
    } finally {
      setBusy(undefined)
    }
  }

  async function markAllRead() {
    for (const g of groups.filter((x) => x.source)) await markRead(g)
  }

  async function joinRoom(g: Group) {
    if (!g.voice) return
    setBusy(g.key)
    setError(undefined)
    try {
      await join(g.voice.communityId, g.voice.channelId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the channel.')
    } finally {
      setBusy(undefined)
    }
  }

  const online = (friends ?? []).filter((f) => presence.has(f.id))

  return (
    <div className="catch-up">
      <div className="catch-up-main">
        <div className="catch-up-band">
          <PatternBand />
          <div className="catch-up-welcome">
            <h2>Welcome back, {name}</h2>
            <p>{places ? summary(groups, awayFor()) : 'Looking at what is new…'}</p>
          </div>
        </div>
        <div className="catch-up-tools">
          <div className="catch-up-filters" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          {groups.some((g) => g.source) && (
            <button
              type="button"
              className="catch-up-all"
              disabled={busy !== undefined}
              onClick={() => void markAllRead()}
            >
              Mark all read
            </button>
          )}
        </div>
        <FormMessage reserve={false} text={error} />
        {places && shown.length === 0 ? (
          <EmptyState>
            <p>{filter === 'all' ? 'You are all caught up.' : 'Nothing here right now.'}</p>
          </EmptyState>
        ) : (
          <ul className="catch-up-list" aria-label="What is new">
            {shown.map((g) => {
              const preview = previews[previewKey(g)]
              return (
                <li key={g.key} className="catch-up-card">
                  <div className="catch-up-head">
                    <span className={`catch-up-mark kind-${g.filter}`} aria-hidden="true" />
                    <Link to={g.href} className="catch-up-title">
                      {g.title}
                      <span>{g.meta}</span>
                    </Link>
                    <span className={`catch-up-tag kind-${g.filter}`}>{g.tag}</span>
                  </div>
                  {preview && (
                    <p className="catch-up-preview">
                      <strong>{preview.who}</strong> {preview.text}
                    </p>
                  )}
                  {g.voice && (
                    <p className="catch-up-preview">
                      <strong>{g.voice.who}</strong> {g.voice.who.includes(' and ') ? 'are' : 'is'}{' '}
                      talking.
                    </p>
                  )}
                  {g.note && <p className="catch-up-preview">{g.note}</p>}
                  <div className="catch-up-actions">
                    {g.voice ? (
                      <button
                        type="button"
                        disabled={busy !== undefined}
                        onClick={() => void joinRoom(g)}
                      >
                        {busy === g.key ? 'Joining…' : 'Join'}
                      </button>
                    ) : (
                      <Link to={g.href} className="catch-up-open">
                        {g.source?.kind === 'conversation' ? 'Reply' : 'Open'}
                      </Link>
                    )}
                    {g.source && (
                      <button
                        type="button"
                        className="secondary"
                        aria-label={`Mark ${g.title} read`}
                        disabled={busy !== undefined}
                        onClick={() => void markRead(g)}
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <aside className="catch-up-side" aria-label="Friends and shortcuts">
        <section className="catch-up-panel">
          <h2>Online now</h2>
          {online.length === 0 ? (
            <p className="muted">None of your friends is online right now.</p>
          ) : (
            <ul className="catch-up-friends">
              {online.map((f) => (
                <li key={f.id}>
                  <Avatar
                    id={f.id}
                    name={f.display_name}
                    avatar={f.avatar}
                    size="small"
                    status={presence.get(f.id)?.status ?? 'online'}
                  />
                  {f.display_name}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="catch-up-panel quick">
          <h2>Quick</h2>
          <Link to="/friends">
            Your friends
            {requests > 0 && <span className="unread-count">{requests}</span>}
          </Link>
          <button type="button" className="link-button" onClick={() => setSwitcherOpen(true)}>
            Jump to a place
          </button>
          <button type="button" className="link-button" onClick={() => setSavedOpen(true)}>
            Messages you saved
          </button>
        </section>
      </aside>
    </div>
  )
}
