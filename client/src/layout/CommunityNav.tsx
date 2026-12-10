// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'
import { communityLevel, useLevels } from '../notifications/levels'
import { useCommunityList } from '../communities/communityList'
import { Link } from '../components/Link'
import { totalUnread, useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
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
export function CommunityNav({ path }: { path: string }) {
  const communities = useCommunityList()
  useLevels()
  const homeUnread = totalUnread(useConversations()) + useFriendRequests()
  const onHome = path === '/' || path.startsWith('/friends') || path.startsWith('/messages')
  // The open community stays in sight in its scrolling list.
  const list = useRef<HTMLDivElement>(null)
  const open = /^\/c\/([^/]+)/.exec(path)?.[1]
  const known = !!communities?.length
  useEffect(() => {
    const box = list.current
    if (!box) return
    const reveal = () => {
      const el = box.querySelector<HTMLElement>('[aria-current="page"]')
      if (!el || box.clientHeight === 0) return
      if (
        el.offsetTop < box.scrollTop ||
        el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight
      )
        box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2
    }
    reveal()
    // A drawer that opens later (narrow windows) shows the list then.
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(reveal)
    watch.observe(box)
    return () => watch.disconnect()
  }, [open, known])

  return (
    <nav className="community-nav" aria-label="Communities">
      <div className="brand" aria-hidden="true">
        <svg viewBox="0 0 30 30" className="brand-logo">
          <circle cx="15" cy="15" r="14" />
          <path d="M8 15c1.8-3.4 3.6-3.4 5.4 0s3.6 3.4 5.4 0 3-3 4.2-1" />
        </svg>
        <span className="brand-name">nosilence</span>
      </div>
      <Link
        to="/"
        className="community-nav-item"
        aria-label={homeUnread ? `Home, ${homeUnread} unread` : 'Home'}
        title="Home: friends and messages"
        aria-current={onHome ? 'page' : undefined}
      >
        <span className="community-mark home" aria-hidden="true">
          <Icon name="home" />
        </span>
        <span className="name">Home</span>
        {homeUnread > 0 && <span className="unread-count">{count(homeUnread)}</span>}
      </Link>
      <div className="community-nav-list" ref={list}>
        {communities?.map((c) => {
          const mentions = c.mentions ?? 0
          const muted = communityLevel(c.id) === 'none'
          const unread = !muted && (c.unread ?? 0) > 0
          const label = mentions
            ? `${c.name}, ${mentions} ${mentions === 1 ? 'mention' : 'mentions'}`
            : unread
              ? `${c.name}, unread messages`
              : c.name
          return (
            <Link
              key={c.id}
              to={`/c/${c.id}`}
              className={[
                'community-nav-item',
                muted && 'muted',
                (mentions > 0 || unread) && 'unread',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={label}
              title={c.name}
              aria-current={path.startsWith(`/c/${c.id}`) ? 'page' : undefined}
            >
              <CommunityMark id={c.id} />
              <span className="name">{c.name}</span>
              {mentions > 0 ? (
                <span className="unread-count">{count(mentions)}</span>
              ) : (
                unread && <span className="unread-dot" />
              )}
            </Link>
          )
        })}
      </div>
      <Link
        to="/new"
        className="community-nav-item add"
        aria-label="Create or join a community"
        title="Create or join a community"
        aria-current={path === '/new' ? 'page' : undefined}
      >
        <span className="community-mark add" aria-hidden="true">
          <Icon name="plus" />
        </span>
        <span className="name">Create or join</span>
      </Link>
    </nav>
  )
}
