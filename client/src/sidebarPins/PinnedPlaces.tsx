// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ApiError } from '../api/http'
import type { PinnedChannel, SidebarPin } from '../api/sidebarPins'
import { channelIcon } from '../communities/channelIcon'
import { shownName } from '../communities/channelName'
import { useCommunityList } from '../communities/communityList'
import { useDraftPlaces } from '../communities/drafts'
import { Link } from '../components/Link'
import { ConversationRow } from '../layout/ConversationRow'
import { DraftMark, RowName } from '../layout/RowName'
import { channelLevel, useLevels } from '../notifications/levels'
import { conversationTitle, useConversations } from '../social/conversationsStore'
import { Icon } from '../ui/Icon'
import { useListKeys } from '../ui/listKeys'
import { useScrollEdges } from '../ui/scrollEdges'
import { toast } from '../ui/toasts'
import { movePin, unpinPlace, usePins } from './pinsStore'

const MOVE_KEYS = 'Shift+ArrowUp Shift+ArrowDown'

type Row = { pin: SidebarPin; name: string; row: ReactNode }

/**
 * The channels and people the user pinned (ADR 0161), under Home whatever is
 * open below: one click from anywhere. Dragged, or moved with Shift and the
 * arrow keys. A place that is gone (its community left) does not show.
 */
export function PinnedPlaces({ path, currentUserId }: { path: string; currentUserId: string }) {
  const { t } = useTranslation()
  const pins = usePins()
  const communities = useCommunityList()
  const conversations = useConversations()

  const rows = pins.flatMap((pin): Row[] => {
    if (pin.type === 'channel') {
      const community = communities?.find((c) => c.id === pin.community_id)
      if (!community) return []
      return [
        {
          pin,
          name: shownName(pin.name),
          row: <ChannelPinRow pin={pin} community={community.name} path={path} />,
        },
      ]
    }
    const c = conversations?.find((x) => x.id === pin.id)
    if (!c) return []
    return [
      {
        pin,
        name: conversationTitle(c, currentUserId),
        row: (
          <ConversationRow
            conversation={c}
            path={path}
            currentUserId={currentUserId}
            aria-keyshortcuts={MOVE_KEYS}
          />
        ),
      },
    ]
  })
  if (rows.length === 0) return null
  return (
    <section className="pinned-places" aria-labelledby="pinned-places-title">
      <h2 className="section-title" id="pinned-places-title">
        {t('sidebarPins.pinned')}
      </h2>
      <PinnedList rows={rows} />
    </section>
  )
}

function PinnedList({ rows }: { rows: Row[] }) {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  useScrollEdges(list)
  useListKeys(list)
  const [dragged, setDragged] = useState<string>()
  const [over, setOver] = useState<string>()
  // Where a row moved with the keys is now, for screen readers.
  const [said, setSaid] = useState('')
  const at = (id: string | undefined) => rows.findIndex((r) => r.pin.id === id)

  const failed = (e: unknown) =>
    toast(e instanceof ApiError ? e.message : t('sidebarPins.couldNotChange'), 'error')

  function onKeyDown(e: KeyboardEvent<HTMLElement>, i: number) {
    // Not from a menu opened from the row.
    if (!e.currentTarget.contains(e.target as Node)) return
    if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const to = i + (e.key === 'ArrowUp' ? -1 : 1)
    if (to < 0 || to >= rows.length) return
    const row = e.currentTarget
    const focused = document.activeElement as HTMLElement | null
    movePin(rows[i].pin.id, rows[to].pin.id).catch(failed)
    setSaid(t('sidebarPins.movedTo', { name: rows[i].name, place: to + 1, count: rows.length }))
    // Moving the row on the page may take the focus off it.
    requestAnimationFrame(() => {
      if (focused && row.contains(focused)) focused.focus()
      row.scrollIntoView?.({ block: 'nearest' })
    })
  }

  return (
    <>
      <ul className="plain-list pinned-list" ref={list} aria-labelledby="pinned-places-title">
        {rows.map(({ pin, name, row }, i) => (
          <li
            key={pin.id}
            className={[
              'pinned-entry',
              dragged === pin.id && 'dragged',
              over === pin.id && dragged !== pin.id && (at(dragged) > i ? 'over-top' : 'over-end'),
            ]
              .filter(Boolean)
              .join(' ')}
            data-keys-row
            draggable
            onDragStart={(e: DragEvent) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', name)
              setDragged(pin.id)
            }}
            onDragEnd={() => {
              setDragged(undefined)
              setOver(undefined)
            }}
            onDragOver={(e) => {
              if (!dragged) return
              e.preventDefault()
              setOver(pin.id)
            }}
            onDrop={(e) => {
              if (!dragged) return
              e.preventDefault()
              movePin(dragged, pin.id).catch(failed)
              setDragged(undefined)
              setOver(undefined)
            }}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {row}
            <button
              type="button"
              className="icon-button unpin"
              aria-label={t('sidebarPins.unpinName', { name })}
              title={t('sidebarPins.unpin')}
              onClick={() => unpinPlace(pin.type, pin.id).catch(failed)}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      <span className="visually-hidden" role="status">
        {said}
      </span>
    </>
  )
}

function ChannelPinRow({
  pin,
  community,
  path,
}: {
  pin: PinnedChannel
  community: string
  path: string
}) {
  const { t } = useTranslation()
  useLevels()
  const drafts = useDraftPlaces()
  const to = `/c/${pin.community_id}/${pin.id}`
  const open = path === to
  const muted = channelLevel(pin.community_id, pin.id) === 'none'
  const unread = muted ? 0 : pin.unread
  const count = pin.mentions || unread
  const drafted = !open && drafts.has(pin.id)
  const name = shownName(pin.name)
  return (
    <Link
      to={to}
      className={['side-item', unread > 0 && 'unread', muted && 'muted'].filter(Boolean).join(' ')}
      title={t('sidebarPins.nameIn', { name, community })}
      aria-current={open ? 'page' : undefined}
      aria-keyshortcuts={MOVE_KEYS}
    >
      <Icon name={channelIcon(pin)} />
      <RowName
        name={name}
        label={
          t('sidebarPins.nameIn', { name, community }) +
          (pin.mentions > 0 ? t('communities.mentionsLabel', { count: pin.mentions }) : '') +
          (unread > 0 ? t('communities.unreadLabel', { count: unread }) : '') +
          (muted ? t('communities.muted') : '') +
          (drafted ? t('layout.draftLabel') : '')
        }
      />
      <span className="pinned-community" aria-hidden="true">
        {community}
      </span>
      {drafted && <DraftMark />}
      {count > 0 && (
        <span
          className={pin.mentions > 0 ? 'unread-count mention-count' : 'unread-count'}
          aria-hidden="true"
        >
          {count >= 100 ? '99+' : count}
        </span>
      )}
    </Link>
  )
}
