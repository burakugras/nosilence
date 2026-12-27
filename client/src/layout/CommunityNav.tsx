// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setCreateJoinOpen } from '../communities/createJoinStore'
import { usePhone } from '../ui/phone'
import { communityList } from './phoneView'
import { Brand } from '../ui/Brand'
import { useCallback, useEffect, useRef, useState } from 'react'
import { communityLevel, useLevels } from '../notifications/levels'
import { useCommunityList } from '../communities/communityList'
import { Link } from '../components/Link'
import { totalUnread, useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { PinnedPlaces } from '../sidebarPins/PinnedPlaces'
import { HelpButton } from '../help/HelpDialog'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon } from '../ui/Icon'

const count = (n: number) => (n > 99 ? '99+' : String(n))

/**
 * The top of the sidebar (ADR 0016, ADR 0055; it replaced the rail of round
 * icons): Home (friends and direct messages), every community with its mark,
 * and creating or joining one. A red count is for what concerns the user:
 * direct messages and friend requests on Home, mentions on a community; other
 * unread messages show as a dot, except in communities set to nothing
 * (ADR 0018).
 */
/** The gap between rows, as in the CSS (`--space-0-5`). */
const ROW_GAP = 2

export function CommunityNav({ path, currentUserId }: { path: string; currentUserId: string }) {
  const { t } = useTranslation()
  const phone = usePhone()
  const communities = useCommunityList()
  useLevels()
  const homeUnread = totalUnread(useConversations()) + useFriendRequests()
  const onHome = path === '/' || path.startsWith('/friends') || path.startsWith('/messages')
  // The open community stays in sight in its scrolling list.
  const list = useRef<HTMLDivElement>(null)
  const open = /^\/c\/([^/]+)/.exec(path)?.[1]
  const known = !!communities?.length
  // More rows above or below the visible ones: that edge fades (ADR 0074).
  const [more, setMore] = useState({ above: false, below: false })
  const edges = useCallback(() => {
    const box = list.current
    if (!box) return
    const above = box.scrollTop > 1
    const below = box.scrollTop + box.clientHeight < box.scrollHeight - 1
    setMore((m) => (m.above === above && m.below === below ? m : { above, below }))
  }, [])
  const listed = communities?.length ?? 0
  useEffect(() => {
    const box = list.current
    if (!box) return
    const reveal = () => {
      const el = box.querySelector<HTMLElement>('[aria-current="page"]')
      // No community open (Home): the edges still fade where rows continue.
      if (!el || box.clientHeight === 0) return edges()
      if (
        el.offsetTop < box.scrollTop ||
        el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight
      )
        // Two rows above it, on a row's edge: no row shows cut (ADR 0074).
        box.scrollTop = Math.max(0, el.offsetTop - 2 * (el.offsetHeight + ROW_GAP))
      edges()
    }
    reveal()
    // A drawer that opens later (narrow windows) shows the list then.
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(reveal)
    watch.observe(box)
    return () => watch.disconnect()
  }, [open, known, listed, edges])

  return (
    <nav
      className={open ? 'community-nav in-community' : 'community-nav'}
      aria-label={t('layout.communities')}
      data-region="communities"
    >
      <div className="brand-row">
        <div aria-hidden="true">
          <Brand />
        </div>
        <HelpButton />
      </div>
      <Link
        to="/"
        className="community-nav-item"
        title={t('layout.homeFriendsAndMessages')}
        aria-current={onHome ? 'page' : undefined}
      >
        <span className="community-mark home" aria-hidden="true">
          <Icon name="home" />
        </span>
        {/* The name is read from hidden text, not aria-label, so the visible
            name and count never disagree with it (WCAG 2.5.3). */}
        <span className="name" aria-hidden="true">
          {t('layout.home')}
        </span>
        {homeUnread > 0 && (
          <span className="unread-count" aria-hidden="true">
            {count(homeUnread)}
          </span>
        )}
        <span className="visually-hidden">
          {homeUnread ? t('layout.homeUnread', { homeUnread }) : t('layout.home')}
        </span>
      </Link>
      <PinnedPlaces path={path} currentUserId={currentUserId} />
      <div
        className={['community-nav-list', more.above && 'more-above', more.below && 'more-below']
          .filter(Boolean)
          .join(' ')}
        ref={list}
        onScroll={edges}
      >
        {communities?.map((c) => {
          const mentions = c.mentions ?? 0
          const muted = communityLevel(c.id) === 'none'
          const unread = !muted && (c.unread ?? 0) > 0
          const label = mentions
            ? t('layout.nameMentions', { name: c.name, count: mentions })
            : unread
              ? t('layout.unreadMessages', { name: c.name })
              : c.name
          return (
            <Link
              key={c.id}
              to={phone ? communityList(c.id) : `/c/${c.id}`}
              className={[
                'community-nav-item',
                muted && 'muted',
                (mentions > 0 || unread) && 'unread',
              ]
                .filter(Boolean)
                .join(' ')}
              title={c.name}
              aria-current={path.startsWith(`/c/${c.id}`) ? 'page' : undefined}
            >
              <CommunityMark id={c.id} color={c.color} picture={c.picture} />
              <span className="name" aria-hidden="true">
                {c.name}
              </span>
              {mentions > 0 ? (
                <span className="unread-count" aria-hidden="true">
                  {count(mentions)}
                </span>
              ) : (
                unread && <span className="unread-dot" />
              )}
              <span className="visually-hidden">{label}</span>
            </Link>
          )
        })}
      </div>
      <button
        type="button"
        className="community-nav-item add"
        aria-label={t('layout.createOrJoinACommunity')}
        aria-haspopup="dialog"
        title={t('layout.createOrJoinACommunity')}
        onClick={() => setCreateJoinOpen(true)}
      >
        <span className="community-mark add" aria-hidden="true">
          <Icon name="plus" />
        </span>
        <span className="name">{t('layout.createOrJoin')}</span>
      </button>
    </nav>
  )
}
