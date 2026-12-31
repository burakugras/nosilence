// SPDX-License-Identifier: AGPL-3.0-only
import { fold } from '../search/terms'
import { LoadFailed } from '../ui/LoadFailed'
import { Trans, useTranslation } from 'react-i18next'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createGroup } from '../api/conversations'
import { ApiError } from '../api/http'
import { listFriends, type Person } from '../api/social'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { useKeptState } from '../data/useKeptState'

const MAX_OTHERS = 9

/**
 * Home > "+" next to Direct messages: start a group with friends (ADR 0015).
 * The conversations themselves are listed in the channel column.
 */
export function MessagesPage() {
  const { t } = useTranslation()
  const [friends, setFriends] = useKeptState<Person[]>('group-friends')
  const [chosen, setChosen] = useState<string[]>([])
  const [name, setName] = useState('')
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string>()
  // Fewer than two chosen: said under the friends, the first takes the focus (ADR 0109).
  const [tooFew, setTooFew] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const tooFewId = useId()

  // Not having heard is not "no friends" (ADR 0185).
  const [unheard, setUnheard] = useState(false)
  const load = useCallback(() => {
    listFriends()
      .then((l) => setFriends(l.friends))
      .catch(() => setUnheard(true))
  }, [setFriends])
  useEffect(load, [load])

  async function create(event: FormEvent) {
    event.preventDefault()
    setError(undefined)
    if (chosen.length < 2) {
      setTooFew(true)
      grid.current?.querySelector<HTMLInputElement>('input:not(:checked)')?.focus()
      return
    }
    try {
      navigate(`/messages/${await createGroup(chosen, name)}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('social.couldNotCreateTheGroup'))
    }
  }

  if (friends === undefined && unheard) return <LoadFailed again={load} />
  if (friends === undefined) return <Skeleton kind="people" rows={4} />
  if (friends.length < 2)
    return (
      // The app's empty state, and the link leads to Friends (ADR 0101).
      <EmptyState>
        <p className="muted">
          <Trans
            i18nKey="social.groupNeedsTwo"
            components={{ go: <Link to="/friends">{null}</Link> }}
          />
        </p>
      </EmptyState>
    )

  const byId = new Map(friends.map((f) => [f.id, f]))
  const words = fold(filter.trim())
  const shown = words
    ? friends.filter((f) => fold(`${f.display_name} ${f.username ?? ''}`).includes(words))
    : friends
  const toggle = (id: string, on: boolean) => {
    setChosen((c) => (on ? [...c, id] : c.filter((x) => x !== id)))
    setTooFew(false)
  }

  // Friends as cards with their pictures; those chosen show above as chips
  // that take them out again (ADR 0075).
  return (
    <form className="new-group" onSubmit={create} noValidate aria-label={t('social.newGroup')}>
      <p className="muted">{t('social.upToTenPeopleIn')}</p>
      <div className="group-chosen" aria-live="polite">
        <span className="section-title">
          {t('social.chosenOf', { length: chosen.length, MAXOTHERS: MAX_OTHERS })}
        </span>
        {chosen.length > 0 && (
          <ul className="group-chips" aria-label={t('social.chosen')}>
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
                    aria-label={t('social.takeOut', { displayName: f.display_name })}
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
          aria-label={t('social.findAFriend')}
          placeholder={t('social.findAFriend')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <div
        className="group-friends"
        ref={grid}
        role="group"
        aria-label={t('social.friendsToChoose')}
        aria-describedby={tooFew ? tooFewId : undefined}
      >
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
        {shown.length === 0 && <p className="muted">{t('social.noFriendMatches')}</p>}
      </div>
      {tooFew && (
        <p id={tooFewId} className="field-error" role="alert">
          {t('social.chooseAtLeastTwoFriends')}
        </p>
      )}
      <div className="group-create">
        <label className="stack-label">
          {t('social.groupNameOptional')}
          <input maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit">{t('social.createGroup')}</button>
      </div>
      <FormMessage text={error} />
    </form>
  )
}
