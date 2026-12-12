// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { useEffect, useState, type FormEvent } from 'react'
import { createGroup } from '../api/conversations'
import { ApiError } from '../api/http'
import { listFriends, type Person } from '../api/social'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'

const MAX_OTHERS = 9

/**
 * Home > "+" next to Direct messages: start a group with friends (ADR 0015).
 * The conversations themselves are listed in the channel column.
 */
export function MessagesPage() {
  const [friends, setFriends] = useState<Person[]>()
  const [chosen, setChosen] = useState<string[]>([])
  const [name, setName] = useState('')
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string>()

  useEffect(() => {
    listFriends()
      .then((l) => setFriends(l.friends))
      .catch(() => setFriends([]))
  }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (chosen.length < 2) return setError('Choose at least two friends.')
    setError(undefined)
    try {
      navigate(`/messages/${await createGroup(chosen, name)}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not create the group.')
    }
  }

  if (friends === undefined) return <Skeleton kind="people" rows={4} />
  if (friends.length < 2)
    return (
      <p className="muted">
        A group needs at least two friends. Add friends on the <Link to="/">Friends</Link> page; for
        one person, use Message next to their name.
      </p>
    )

  const byId = new Map(friends.map((f) => [f.id, f]))
  const words = filter.trim().toLowerCase()
  const shown = words
    ? friends.filter((f) => `${f.display_name} ${f.username ?? ''}`.toLowerCase().includes(words))
    : friends
  const toggle = (id: string, on: boolean) =>
    setChosen((c) => (on ? [...c, id] : c.filter((x) => x !== id)))

  // Friends as cards with their pictures; those chosen show above as chips
  // that take them out again (ADR 0075).
  return (
    <form className="new-group" onSubmit={create} noValidate aria-label="New group">
      <p className="muted">Up to ten people in all, chosen from your friends.</p>
      <div className="group-chosen" aria-live="polite">
        <span className="section-title">
          Chosen {chosen.length} of {MAX_OTHERS}
        </span>
        {chosen.length > 0 && (
          <ul className="group-chips" aria-label="Chosen">
            {chosen.map((id) => {
              const f = byId.get(id)
              if (!f) return null
              return (
                <li key={id}>
                  <Avatar id={f.id} name={f.display_name} avatar={f.avatar} size="small" />
                  {f.display_name}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Take ${f.display_name} out`}
                    onClick={() => toggle(id, false)}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {friends.length > 6 && (
        <input
          type="search"
          className="group-filter"
          aria-label="Find a friend"
          placeholder="Find a friend"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <div className="group-friends">
        {shown.map((f) => {
          const on = chosen.includes(f.id)
          return (
            <label
              key={f.id}
              className={on ? 'level-card group-friend on' : 'level-card group-friend'}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={!on && chosen.length >= MAX_OTHERS}
                onChange={(e) => toggle(f.id, e.target.checked)}
              />
              <Avatar id={f.id} name={f.display_name} avatar={f.avatar} />
              <span className="level-text">
                <span className="level-label">{f.display_name}</span>{' '}
                {f.username && <span className="level-hint">@{f.username}</span>}
              </span>
              <span className="group-tick" aria-hidden="true">
                {on && <Icon name="check" />}
              </span>
            </label>
          )
        })}
        {shown.length === 0 && <p className="muted">No friend matches.</p>}
      </div>
      <div className="group-create">
        <label className="stack-label">
          Group name (optional)
          <input maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" disabled={chosen.length < 2}>
          Create group
        </button>
      </div>
      <FormMessage text={error} />
    </form>
  )
}
