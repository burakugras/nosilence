// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card (ADR 0069): their band of shapes, picture, names, status and
 * what can be done with them. A community's member card adds its role and
 * moderation; in conversations this one is used as it is.
 */
import type { ReactNode } from 'react'
import { openDirect } from '../api/conversations'
import { blockUser, requestFriend } from '../api/social'
import { useFriendsPresence } from '../presence/friendsPresence'
import { liveStatusText, STATUS_LABEL, type Status } from '../presence/status'
import { navigate } from '../router'
import { openUserSettings } from '../settings/settingsDialog'
import { Avatar, FigureBand } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { useCardActions } from './cardActions'
import { useFriendship } from './friendsStore'

/** Who a card is about: the fields every list of people has. */
export type CardPerson = {
  id: string
  display_name: string
  username?: string | null
  avatar?: number | null
}

/** The top of a person's card: band, picture with status, names, a badge. */
export function PersonCardHead({
  person,
  status,
  statusText,
  badge,
}: {
  person: CardPerson
  status?: Status
  statusText?: string | null
  badge?: ReactNode
}) {
  return (
    <div className="person-card-head">
      <FigureBand id={person.id} className="person-card-band" />
      <Avatar
        id={person.id}
        name={person.display_name}
        avatar={person.avatar}
        status={status}
        size="large"
      />
      <div className="person-card-names">
        <strong>{person.display_name}</strong>
        {person.username && <span className="muted">@{person.username}</span>}
        {(status || badge) && (
          <span className="person-card-line">
            {status && <span className="muted">{STATUS_LABEL[status]}</span>}
            {badge}
          </span>
        )}
      </div>
      {statusText && <p className="card-status">{statusText}</p>}
    </div>
  )
}

/**
 * The friend action on a card: Add friend, or what already is (friends, a
 * request either way), so the card never offers what is done.
 */
export function FriendAction({
  person,
  act,
}: {
  person: CardPerson
  act: (action: () => Promise<unknown>, keepOpenWith?: string) => Promise<void>
}) {
  const friendship = useFriendship(person.id)
  if (friendship === 'friend')
    return (
      <p className="person-card-note">
        <Icon name="people" /> Friends
      </p>
    )
  if (friendship === 'sent')
    return (
      <p className="person-card-note">
        <Icon name="clock" /> Friend request sent
      </p>
    )
  return (
    <button
      type="button"
      onClick={() =>
        void act(async () => {
          const result = await requestFriend({ user_id: person.id })
          return result === 'accepted'
            ? `You and ${person.display_name} are now friends.`
            : 'Friend request sent.'
        }, '')
      }
    >
      <Icon name="plus" /> {friendship === 'asked' ? 'Accept friend request' : 'Add friend'}
    </button>
  )
}

/** A person's card outside a community: in a direct message or group chat. */
export function PersonCard({
  person,
  anchor,
  currentUserId,
  onClose,
}: {
  person: CardPerson
  anchor: HTMLElement
  currentUserId: string
  onClose: () => void
}) {
  const { act, messages } = useCardActions(onClose)
  const presence = useFriendsPresence().get(person.id)
  const self = person.id === currentUserId
  // Only friends' presence is known outside a community.
  const status: Status | undefined = presence?.status
  const statusText = presence
    ? liveStatusText(presence.status_text, presence.status_expires_at)
    : null
  return (
    <Popover anchor={anchor} label={person.display_name} onClose={onClose} className="person-card">
      <PersonCardHead person={person} status={status} statusText={statusText} />
      <div className="menu">
        {self ? (
          <button
            type="button"
            onClick={() => {
              onClose()
              openUserSettings('profile')
            }}
          >
            <Icon name="gear" /> Edit profile
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                void act(async () => navigate(`/messages/${await openDirect(person.id)}`))
              }
            >
              <Icon name="chat" /> Message
            </button>
            <FriendAction person={person} act={act} />
            <hr />
            <button
              type="button"
              className="danger-item"
              onClick={() =>
                window.confirm(
                  `Block ${person.display_name}? You will not get messages or friend requests from them, and they are not told.`,
                ) && void act(() => blockUser(person.id), `${person.display_name} is blocked.`)
              }
            >
              <Icon name="ban" /> Block
            </button>
          </>
        )}
      </div>
      {messages}
    </Popover>
  )
}
