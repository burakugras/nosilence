// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * A person's card (ADR 0069): their band of shapes, picture, names, status and
 * what can be done with them. A community's member card adds its role and
 * moderation; in conversations this one is used as it is.
 */
import type { ReactNode } from 'react'
import { openDirect } from '../api/conversations'
import { blockUser, requestFriend } from '../api/social'
import { useFriendsPresence } from '../presence/friendsPresence'
import { liveStatusText, statusLabel, type Game, type Status } from '../presence/status'
import { navigate } from '../router'
import { openUserSettings } from '../settings/settingsDialog'
import { Avatar, FigureBand } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { useBio } from './useBio'
import { useCardActions } from './cardActions'
import { useFriendship } from './friendsStore'
import { confirmAction } from '../ui/confirm'
import { GameLine } from '../games/GameViews'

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
  game,
  badge,
}: {
  person: CardPerson
  status?: Status
  statusText?: string | null
  /** The game they are playing (ADR 0117), with for how long. */
  game?: Game | null
  badge?: ReactNode
}) {
  const { t } = useTranslation()
  const friendship = useFriendship(person.id)
  const bio = useBio(person.id)
  // What already is between you shows with the status, not among the
  // actions, where it read like one more button (ADR 0087).
  const tie =
    friendship === 'friend'
      ? t('social.youAreFriends')
      : friendship === 'sent'
        ? t('social.friendRequestSent')
        : null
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
        {(status || badge || tie) && (
          <span className="person-card-line">
            {status && <span className="muted">{statusLabel(status)}</span>}
            {tie && (
              <span className="person-card-tie">
                <Icon name={friendship === 'friend' ? 'people' : 'clock'} /> {tie}
              </span>
            )}
            {badge}
          </span>
        )}
      </div>
      {game && (
        <p className="card-status card-game">
          <GameLine game={game} long />
        </p>
      )}
      {statusText && <p className="card-status">{statusText}</p>}
      {bio && (
        <section className="person-card-about" aria-label={t('social.aboutMe')}>
          <h3>{t('social.aboutMe')}</h3>
          <p>{bio}</p>
        </section>
      )}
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
  const { t } = useTranslation()
  const friendship = useFriendship(person.id)
  // Friends already, or asked: said in the card's head instead.
  if (friendship === 'friend' || friendship === 'sent') return null
  return (
    <button
      type="button"
      onClick={() =>
        void act(async () => {
          const result = await requestFriend({ user_id: person.id })
          return result === 'accepted'
            ? t('social.youAndAreNowFriends2', { displayName: person.display_name })
            : t('social.friendRequestSent2')
        }, '')
      }
    >
      <Icon name="plus" />{' '}
      {friendship === 'asked' ? t('social.acceptFriendRequest') : t('social.addFriend')}
    </button>
  )
}

/** A person's card outside a community: in a direct message or group chat. */
export function PersonCard({
  person,
  anchor,
  currentUserId,
  onBan,
  onClose,
}: {
  person: CardPerson
  anchor: HTMLElement
  currentUserId: string
  /** In a community the user runs: who wrote here and left can be banned (ADR 0213). */
  onBan?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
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
      <PersonCardHead
        person={person}
        status={status}
        statusText={statusText}
        game={presence?.game}
      />
      <div className="menu">
        {self ? (
          <button
            type="button"
            onClick={() => {
              onClose()
              openUserSettings('profile')
            }}
          >
            <Icon name="gear" /> {t('social.editProfile')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                void act(async () => navigate(`/messages/${await openDirect(person.id)}`))
              }
            >
              <Icon name="chat" /> {t('social.message')}
            </button>
            <FriendAction person={person} act={act} />
            <hr />
            {onBan && (
              <button type="button" className="danger-item" onClick={onBan}>
                <Icon name="ban" /> {t('communities.ban')}
              </button>
            )}
            <button
              type="button"
              className="danger-item"
              onClick={async () => {
                const text = t('social.blockYouWillNotGet', { displayName: person.display_name })
                if (await confirmAction(text, t('ui.blockIt')))
                  void act(
                    () => blockUser(person.id),
                    t('social.isBlocked', { displayName: person.display_name }),
                  )
              }}
            >
              <Icon name="user-x" /> {t('social.block')}
            </button>
          </>
        )}
      </div>
      {messages}
    </Popover>
  )
}
