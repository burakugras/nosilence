// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One friend in full (ADR 0172): their picture large, what they are doing, the
 * last message with them and the communities shared. Beside the friends where
 * there is room, else in a popover over their card.
 */
import { useUserEvents } from '../gateway/userLive'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Person } from '../api/social'
import { shownName } from '../communities/channelName'
import { useCommunityList } from '../communities/communityList'
import { Link } from '../components/Link'
import { GameLine } from '../games/GameViews'
import { newest, sent, type Preview } from '../home/newest'
import type { FriendVoice } from '../presence/friendsActivity'
import type { FriendPresence } from '../presence/friendsPresence'
import { liveStatusText, statusLabel } from '../presence/status'
import { Avatar, FigureArt } from '../ui/Avatar'
import { figureFor } from '../ui/colors'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon } from '../ui/Icon'
import { useLook } from '../ui/looks'
import { channelOf, useCall } from '../voice/call'
import { useConversations } from './conversationsStore'
import { useBio, useShared } from './useBio'

export type FriendActions = {
  /** Going into a room now: no second one meanwhile. */
  joining: string | undefined
  onJoin: (p: Person, voice: FriendVoice) => void
  onMessage: (p: Person) => void
  onRemove: (p: Person) => void
  onBlock: (p: Person) => void
}

/** Their photo or pattern across the top. */
export function FriendArt({ person: p }: { person: Person }) {
  const look = useLook(p.id)
  return (
    <div className="friend-art" style={{ background: figureFor(p.id, look).bg }}>
      {p.avatar ? (
        <Avatar id={p.id} name={p.display_name} avatar={p.avatar} />
      ) : (
        <FigureArt id={p.id} />
      )}
    </div>
  )
}

export function JoinButton({
  person: p,
  voice,
  joining,
  onJoin,
}: { person: Person; voice: FriendVoice } & Pick<FriendActions, 'joining' | 'onJoin'>) {
  const { t } = useTranslation()
  return (
    <button type="button" disabled={joining !== undefined} onClick={() => onJoin(p, voice)}>
      {joining === p.id ? t('home.joining') : t('home.join')}
    </button>
  )
}

export function FriendDetails({
  person: p,
  live,
  voice,
  currentUserId,
  actions,
}: {
  person: Person
  live?: FriendPresence
  voice?: FriendVoice
  currentUserId: string
  actions: FriendActions
}) {
  const { t } = useTranslation()
  const bio = useBio(p.id)
  const shared = useShared(p.id)
  const mine = useCommunityList()
  const communities = (mine ?? []).filter((c) => shared?.includes(c.id))
  const here = channelOf(useCall())?.id
  const status = live?.status ?? (voice ? 'online' : 'offline')
  const text = live ? liveStatusText(live.status_text, live.status_expires_at) : null
  const community = voice && mine?.find((c) => c.id === voice.community_id)
  const joinable = voice && here !== voice.channel_id
  return (
    <>
      <FriendArt person={p} />
      <div className="friend-details">
        <h2>{p.display_name}</h2>
        {p.username && (
          <p className="person-handle" title={`@${p.username}`}>
            @{p.username}
          </p>
        )}
        <button
          type="button"
          className={joinable ? 'secondary friend-message' : 'friend-message'}
          onClick={() => actions.onMessage(p)}
        >
          <Icon name="chat" />
          {t('social.message')}
        </button>

        <h3>{t('social.rightNow')}</h3>
        {voice && (
          <div className="friend-room">
            <CommunityMark
              id={voice.community_id}
              color={community?.color}
              picture={community?.picture}
            />
            <span className="friend-words">
              <strong>
                <Link to={`/c/${voice.community_id}/${voice.channel_id}`}>
                  {shownName(voice.channel_name)}
                </Link>
              </strong>
              <span>{voice.community_name}</span>
            </span>
            {joinable && (
              <JoinButton
                person={p}
                voice={voice}
                joining={actions.joining}
                onJoin={actions.onJoin}
              />
            )}
          </div>
        )}
        {live?.game && (
          <p className="friend-now">
            <GameLine game={live.game} long />
          </p>
        )}
        {/* In a room they are plainly around: only more than that is said. */}
        {(!voice || text || status !== 'online') && (
          <p className="friend-now">
            <span className={`friend-dot ${status}`} aria-hidden="true" />
            <span>
              {statusLabel(status)}
              {text && ` · ${text}`}
            </span>
          </p>
        )}

        <LastMessage person={p} currentUserId={currentUserId} />

        {bio && (
          <>
            <h3>{t('social.aboutMe')}</h3>
            <p className="friend-bio">{bio}</p>
          </>
        )}
        {communities.length > 0 && (
          <>
            <h3>{t('social.sharedCommunities')}</h3>
            <ul className="friend-shared" aria-label={t('social.sharedCommunities')}>
              {communities.map((c) => (
                <li key={c.id}>
                  <Link to={`/c/${c.id}`}>
                    <CommunityMark id={c.id} color={c.color} picture={c.picture} />
                    <span>{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="friend-rare">
          <button type="button" className="link-button" onClick={() => actions.onRemove(p)}>
            {t('social.removeFriend')}
          </button>
          <button type="button" className="link-button block" onClick={() => actions.onBlock(p)}>
            {t('social.block')}
          </button>
        </div>
      </div>
    </>
  )
}

/** The newest of the direct conversation with them, opened on this device. */
function LastMessage({ person, currentUserId }: { person: Person; currentUserId: string }) {
  const { t } = useTranslation()
  const talk = useConversations()?.find(
    (c) => c.kind === 'direct' && c.members.some((m) => m.id === person.id),
  )
  const id = talk?.last_message_at ? talk.id : undefined
  const key = `${id}:${talk?.last_message_at}`
  const [last, setLast] = useState<{ key: string; preview: Preview | null }>()
  // Edited since (ADR 0215); one written or deleted changes the key.
  const [edits, setEdits] = useState(0)
  useUserEvents((event, payload) => {
    if (event === 'dm_updated' && (payload as { conversation_id: string }).conversation_id === id)
      setEdits((n) => n + 1)
  })
  useEffect(() => {
    if (!id) return
    let active = true
    newest({ kind: 'conversation', conversationId: id }, currentUserId).then(
      (preview) => active && setLast({ key, preview }),
      () => active && setLast({ key, preview: null }),
    )
    return () => {
      active = false
    }
  }, [id, key, edits, currentUserId])
  const known = last?.key === key ? last.preview : undefined
  if (!id || known === null) return null
  return (
    <>
      <h3>{t('social.lastMessage')}</h3>
      {known ? (
        <Link to={`/messages/${id}`} className="friend-last">
          <span>{known.text}</span>
          <time dateTime={known.at}>{sent(known.at)}</time>
        </Link>
      ) : (
        // Its place, not yet a link: it would have no words.
        <div className="friend-last" aria-hidden="true">
          <span className="skeleton-bar" />
        </div>
      )}
    </>
  )
}
