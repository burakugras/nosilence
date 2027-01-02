// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { openDirect } from '../api/conversations'
import { ApiError } from '../api/http'
import type { Places } from '../api/places'
import type { Person } from '../api/social'
import { navigate, useLocation } from '../router'
import { useConversations } from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toasts'
import { useEscape } from '../ui/useEscape'
import { buildPlaces, rankPlaces, type Ranked } from './places'
import { recentPlaces } from './recent'
import { setSwitcherOpen, useSwitcherOpen } from './switcherStore'
import { cachedFriends, cachedPlaces, forgetSwitcherData, loadSwitcherData } from './data'

/** The quick switcher (ADR 0051), while it is open. */
export function QuickSwitcher({ currentUserId }: { currentUserId: string }) {
  // Loaded once soon after signing in, so the first opening is full too.
  useEffect(() => {
    const timer = window.setTimeout(() => void loadSwitcherData(), 1500)
    return () => {
      window.clearTimeout(timer)
      forgetSwitcherData()
    }
  }, [currentUserId])
  return useSwitcherOpen() ? <SwitcherPanel currentUserId={currentUserId} /> : null
}

/** The name with the matched letters in bold. */
function Highlighted({ name, hits }: { name: string; hits: number[] }) {
  if (hits.length === 0) return <>{name}</>
  const marked = new Set(hits)
  return <>{Array.from(name, (c, i) => (marked.has(i) ? <mark key={i}>{c}</mark> : c))}</>
}

function PlaceIcon({ place }: { place: Ranked }) {
  if (place.person)
    // In the same 28 px slot as the other marks, so every name starts in line.
    return (
      <span className="switcher-icon">
        <Avatar
          id={place.person.id}
          name={place.person.display_name}
          avatar={place.person.avatar}
          size="small"
        />
      </span>
    )
  if (place.kind === 'community')
    // Its own mark, as on the rail (ADR 0094).
    return (
      <span className="switcher-icon">
        <CommunityMark
          id={place.communityId ?? place.key}
          color={place.color}
          picture={place.picture}
        />
      </span>
    )
  const icon = place.kind === 'voice' ? 'speaker' : place.kind === 'group' ? 'people' : 'hash'
  return (
    <span className="switcher-icon">
      <Icon name={icon} />
    </span>
  )
}

function SwitcherPanel({ currentUserId }: { currentUserId: string }) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const [active, setActive] = useState(0)
  const [places, setPlaces] = useState<Places | undefined>(cachedPlaces)
  const [friends, setFriends] = useState<Person[]>(() => cachedFriends() ?? [])
  const conversations = useConversations()
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const recent = useMemo(() => recentPlaces(currentUserId), [currentUserId])

  useEffect(() => {
    let live = true
    void loadSwitcherData().then((got) => {
      if (!live) return
      if (got.places) setPlaces(got.places)
      if (got.friends) setFriends(got.friends)
    })
    const opener = document.activeElement
    input.current?.focus()
    return () => {
      live = false
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const all = useMemo(
    () => buildPlaces(places, conversations, friends, currentUserId),
    [places, conversations, friends, currentUserId],
  )
  // The community open now: its channels come first (ADR 0094).
  const here = useLocation().path.match(/^\/c\/([^/]+)/)?.[1]
  const rows = useMemo(
    () => rankPlaces(all, typed, recent, undefined, here),
    [all, typed, recent, here],
  )
  const current = Math.min(active, Math.max(rows.length - 1, 0))
  const empty = !typed.trim() || typed.trim() === '#' || typed.trim() === '@'

  const close = () => setSwitcherOpen(false)
  useEscape(close)
  async function go(place: Ranked | undefined) {
    if (!place) return
    close()
    if (place.kind === 'friend' && place.person) {
      try {
        navigate(`/messages/${await openDirect(place.person.id)}`)
      } catch (e) {
        toast(e instanceof ApiError ? e.message : t('home.couldNotOpenTheConversation'), 'error')
      }
    } else navigate(place.key)
  }

  // Keys pressed before the list has come: done once it has (ADR 0136).
  const waiting = useRef<{ step: number; enter: boolean }>({ step: 0, enter: false })
  useEffect(() => {
    if (rows.length === 0 || !places) return
    const { step, enter } = waiting.current
    if (!step && !enter) return
    waiting.current = { step: 0, enter: false }
    const at = (((current + step) % rows.length) + rows.length) % rows.length
    setActive(at)
    if (enter) void go(rows[at])
    // Only when the list changes; `current` and `go` follow it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, places])

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      if (rows.length === 0 || !places) {
        waiting.current.step += step
        return
      }
      setActive((current + step + rows.length) % rows.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (!places && (rows.length === 0 || typed.trim())) waiting.current.enter = true
      else void go(rows[current])
    } else if (e.key === 'Tab') e.preventDefault()
  }

  const optionId = (i: number) => `${listId}-${i}`
  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView({ block: 'nearest' })
  })

  return (
    <div
      className="modal-backdrop switcher-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        className="switcher"
        role="dialog"
        aria-modal="true"
        aria-label={t('switcher.quickSwitcher')}
      >
        <div className="switcher-field">
          <Icon name="search" />
          <input
            ref={input}
            role="combobox"
            aria-label={t('switcher.whereTo')}
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={rows.length > 0 ? optionId(current) : undefined}
            placeholder={t('switcher.whereToAChannelA')}
            value={typed}
            maxLength={100}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setTyped(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKey}
          />
        </div>
        {empty && rows.length > 0 && (
          <p className="switcher-section" aria-hidden="true">
            {rows.some((r) => r.unread > 0) ? t('switcher.unreadAndRecent') : t('switcher.recent')}
          </p>
        )}
        <ul id={listId} role="listbox" aria-label={t('switcher.places')} className="switcher-list">
          {rows.map((place, i) => (
            <li
              key={place.key}
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              className={place.unread > 0 ? 'unread' : undefined}
              onMouseMove={() => i !== current && setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void go(place)}
            >
              <PlaceIcon place={place} />
              <span className="switcher-name">
                <Highlighted name={place.name} hits={place.hits} />
              </span>
              {place.detail && place.communityId && (
                // Which community, at a glance: its mark before its name (ADR 0094).
                <CommunityMark
                  id={place.communityId}
                  color={place.color}
                  picture={place.picture}
                  size="small"
                />
              )}
              {place.detail && <span className="switcher-detail">{place.detail}</span>}
              <span className="visually-hidden">, {t(`switcher.kind_${place.kind}`)}</span>
              {place.mentions > 0 && place.kind !== 'community' ? (
                <span
                  className="unread-count"
                  aria-label={t('switcher.unread', { mentions: place.mentions })}
                >
                  {place.mentions > 99 ? '99+' : place.mentions}
                </span>
              ) : (
                place.unread > 0 && (
                  <span className="switcher-dot" aria-label={t('switcher.unread2')} />
                )
              )}
            </li>
          ))}
        </ul>
        {rows.length === 0 && (
          <p className="switcher-empty" role="status">
            {empty
              ? t('switcher.typeAChannelACommunity')
              : t('switcher.nothingCalled', { value: typed.trim() })}
          </p>
        )}
        <p className="switcher-hints" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t('switcher.move')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('switcher.open')}
          </span>
          <span>
            <kbd>Esc</kbd> {t('switcher.close')}
          </span>
          <span>
            <kbd>#</kbd> {t('switcher.channels')}
          </span>
          <span>
            <kbd>@</kbd> {t('switcher.people')}
          </span>
        </p>
      </div>
    </div>
  )
}
