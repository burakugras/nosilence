// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useCommunityList } from '../communities/communityList'
import { Link } from '../components/Link'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon } from '../ui/Icon'
import { channelOf, useCall } from '../voice/call'
import { names, type Room } from './catchUpGroups'

/** Pictures shown in a room; the rest are a number. */
const FACES = 4

/**
 * The voice rooms on top of Home (ADR 0168, 0173): a card for each room
 * friends are in, their pictures on a coloured ground, and Join. A room
 * without friends is a quiet card with free seats.
 */
export function Rooms({
  rooms,
  busy,
  onJoin,
}: {
  /** Undefined while they load: two quiet cards keep their place. */
  rooms?: Room[]
  /** The room being joined. */
  busy?: string
  onJoin: (room: Room) => void
}) {
  const { t } = useTranslation()
  const communities = useCommunityList()
  const here = channelOf(useCall())?.id
  if (rooms?.length === 0) return null
  return (
    <section className="home-block">
      <h3>{t('home.voiceRooms')}</h3>
      {!rooms ? (
        <div className="home-rooms" aria-hidden="true">
          <div className="home-room quiet waiting" />
          <div className="home-room quiet waiting" />
        </div>
      ) : (
        <ul className="home-rooms" aria-label={t('home.voiceRooms')}>
          {rooms.map((room) => {
            const community = communities?.find((c) => c.id === room.communityId)
            const quiet = room.people.length === 0
            const more = room.people.length - FACES
            return (
              <li key={room.channelId} className={quiet ? 'home-room quiet' : 'home-room'}>
                <div className="home-room-faces" aria-hidden={quiet || undefined}>
                  {quiet
                    ? [0, 1, 2].map((i) => <span key={i} className="home-seat" />)
                    : room.people.slice(0, FACES).map((p) => (
                        <span key={p.id} title={p.display_name}>
                          <Avatar id={p.id} name={p.display_name} avatar={p.avatar} />
                          <span className="visually-hidden">{p.display_name}</span>
                        </span>
                      ))}
                  {more > 0 && <span className="home-room-more">+{more}</span>}
                </div>
                <div className="home-room-words">
                  <Link to={`/c/${room.communityId}/${room.channelId}`}>{room.name}</Link>
                  <p className="home-room-place">
                    <CommunityMark
                      id={room.communityId}
                      color={community?.color}
                      picture={community?.picture}
                      size="small"
                    />
                    <span>{room.community}</span>
                  </p>
                  {room.sharing.length > 0 && (
                    <p className="home-room-sharing">
                      <Icon name="screen" />
                      {t('home.sharingScreen', {
                        count: room.sharing.length,
                        who: names(room.sharing),
                      })}
                    </p>
                  )}
                </div>
                <div className="home-room-foot">
                  {here !== room.channelId && (
                    <button
                      type="button"
                      className={quiet ? 'secondary' : undefined}
                      disabled={busy !== undefined}
                      onClick={() => onJoin(room)}
                    >
                      {busy === room.channelId ? t('home.joining') : t('home.join')}
                    </button>
                  )}
                  <span>
                    {here === room.channelId
                      ? t('home.youAreHere')
                      : quiet
                        ? t('home.noFriendsHere')
                        : t('home.peopleTalking', { count: room.people.length })}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
