// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * A voice room's page head (ADR 0071, ADR 0083): the people in the room as
 * large cards, who speaks framed in green, the call's own controls in its
 * header line, and "Join the room" under the cards. Above the room's chat; it
 * folds to its header line.
 */
import { useState } from 'react'
import type { Channel } from '../api/communities'
import { FormMessage } from '../components/Field'
import { canShareScreen } from '../voice/canShareScreen'
import { Icon } from '../ui/Icon'
import { callPlace, channelOf, endCall } from '../voice/call'
import { toggleDeafen, toggleMute, useCallState, useControls } from '../voice/callState'
import { toggleCamera, useCamera } from '../voice/camera'
import { toggleScreenShare, useScreenShare, watchScreen } from '../voice/screenShare'
import { VoiceCards } from '../voice/VoiceCards'
import { openBoard, useBoard } from '../board/board'
import type { OnlineMember } from '../gateway/types'
import { openWatch, useWatch } from '../watch/watchTogether'
import { useCommunity } from './communityContext'
import { useJoinVoice } from './useJoinVoice'

/** At most this many empty seats are drawn; the label gives the number. */
const SEATS_SHOWN = 8

export function VoiceRoomScene({ channel }: { channel: Channel }) {
  const { t } = useTranslation()
  const { community, live, currentUserId } = useCommunity()
  const { call, joining, message, joinChannel } = useJoinVoice(community)
  const { speaking } = useCallState()
  const [folded, setFolded] = useState(false)
  const here = live.online.filter((m) => m.voice_channel_id === channel.id)
  const inThisCall = channelOf(call)?.id === channel.id
  const count = t('communities.peopleHere', { count: here.length })

  return (
    <section
      className={folded ? 'room-scene folded' : 'room-scene'}
      aria-label={t('communities.room', { name: channel.name })}
    >
      <div className="room-scene-head">
        {here.length > 0 && <span className="live-dot" aria-hidden="true" />}
        <strong>{here.length === 0 ? t('communities.nobodyHereYet') : count}</strong>
        {inThisCall && <span className="room-scene-you">{t('communities.youAreHere')}</span>}
        <RoomNow here={here} me={currentUserId} inCall={inThisCall} folded={folded} />
        {inThisCall && <CallControls />}
        <button
          type="button"
          className="icon-button room-scene-fold"
          aria-expanded={!folded}
          aria-label={folded ? t('communities.showTheRoom') : t('communities.hideTheRoom')}
          title={folded ? t('communities.showTheRoom') : t('communities.hideTheRoom')}
          onClick={() => setFolded(!folded)}
        >
          <Icon name="chevron" />
        </button>
      </div>
      {!folded && (
        <>
          <div className="room-stage">
            {here.length > 0 ? (
              <VoiceCards
                people={here}
                speaking={inThisCall ? speaking : []}
                currentUserId={currentUserId}
                room
                inCall={inThisCall}
              />
            ) : (
              <div className="room-empty">
                {/* The room's empty seats in the community's colours (ADR 0094). */}
                <span className="room-seats" aria-hidden="true">
                  {Array.from(
                    { length: Math.min(channel.capacity ?? SEATS_SHOWN, SEATS_SHOWN) },
                    (_, i) => (
                      <span key={i} className={i % 2 ? 'seat b' : 'seat a'} />
                    ),
                  )}
                </span>
                {channel.capacity != null && (
                  <span className="room-seats-label">
                    {t('communities.emptySeats', { count: channel.capacity })}
                  </span>
                )}
                <p>{t('communities.itSQuietHereJoin')}</p>
              </div>
            )}
            {!inThisCall && (
              <button
                type="button"
                className="room-join"
                disabled={joining !== undefined}
                onClick={() => void joinChannel(channel)}
              >
                <Icon name="speaker" />
                {joining === channel.id
                  ? t('communities.joining')
                  : call
                    ? t('communities.joinHereLeaves', { name: callPlace(call) })
                    : t('communities.joinTheRoom')}
              </button>
            )}
          </div>
          <FormMessage reserve={false} text={message} />
        </>
      )}
    </section>
  )
}

/**
 * What goes on in the room and is not in sight (ADR 0179), in its header line:
 * screens shared while the cards are folded away, a video or the whiteboard
 * the user hid. A click shows it.
 */
function RoomNow({
  here,
  me,
  inCall,
  folded,
}: {
  here: OnlineMember[]
  me: string
  inCall: boolean
  folded: boolean
}) {
  const { t } = useTranslation()
  const { watching } = useScreenShare()
  const { session, open } = useWatch()
  const { board, open: boardOpen } = useBoard()
  // The cards say who shares, unless they are away.
  const screens = folded ? here.filter((m) => m.screen_sharing && m.id !== watching) : []
  const video = inCall && !!session && session.host !== me && (!open || !!watching)
  const drawing = inCall && !session && !!board && (!boardOpen || !!watching)
  if (screens.length === 0 && !video && !drawing) return null
  return (
    <div className="room-now">
      {screens.map((m) =>
        inCall && m.id !== me ? (
          <button
            key={m.id}
            type="button"
            className="room-now-item"
            aria-label={t('communities.watchSScreen', { displayName: m.display_name })}
            title={t('communities.watchSScreen', { displayName: m.display_name })}
            onClick={() => watchScreen(m.id)}
          >
            <Icon name="screen" />
            <span>{m.display_name}</span>
          </button>
        ) : (
          <span
            key={m.id}
            className="room-now-item"
            title={
              m.id === me
                ? t('communities.youAreSharingYourScreen')
                : t('voice.sScreen', { name: m.display_name })
            }
          >
            <Icon name="screen" />
            <span>{m.id === me ? t('communities.youAreSharingYourScreen') : m.display_name}</span>
          </span>
        ),
      )}
      {video && (
        <button
          type="button"
          className="room-now-item"
          title={t('watch.openTheVideo')}
          aria-label={t('watch.openTheVideo')}
          onClick={() => openWatch(true)}
        >
          <Icon name="play" />
          <span>{t('watch.video')}</span>
        </button>
      )}
      {drawing && (
        <button
          type="button"
          className="room-now-item"
          title={t('board.showIt')}
          aria-label={t('board.showIt')}
          onClick={openBoard}
        >
          <Icon name="edit" />
          <span>{t('board.whiteboard')}</span>
        </button>
      )}
    </div>
  )
}

/**
 * Mute, deafen, camera, screen and leave: the call's controls, in the room's
 * header (and a conversation call's, ADR 0110, with its own leave label).
 */
export function CallControls({ leaveLabel }: { leaveLabel?: string }) {
  const { t } = useTranslation()
  const { muted, deafened } = useControls()
  const camera = useCamera()
  const { sharing } = useScreenShare()
  return (
    <div className="room-control-row" role="group" aria-label={t('communities.callControls')}>
      <button
        type="button"
        className={muted ? 'room-control off' : 'room-control'}
        aria-pressed={muted}
        aria-label={t('communities.mute')}
        title={muted ? t('communities.unmute') : t('communities.mute')}
        onClick={toggleMute}
      >
        <Icon name={muted ? 'micOff' : 'mic'} />
      </button>
      <button
        type="button"
        className={deafened ? 'room-control off' : 'room-control'}
        aria-pressed={deafened}
        aria-label={t('communities.deafen')}
        title={deafened ? t('communities.undeafen') : t('communities.deafen')}
        onClick={toggleDeafen}
      >
        <Icon name={deafened ? 'headphonesOff' : 'headphones'} />
      </button>
      <button
        type="button"
        className={camera.on ? 'room-control on' : 'room-control'}
        aria-pressed={camera.on}
        aria-label={t('communities.camera')}
        title={camera.on ? t('communities.turnOffCamera') : t('communities.turnOnCamera')}
        onClick={() => void toggleCamera()}
      >
        <Icon name={camera.on ? 'camera' : 'cameraOff'} />
      </button>
      {canShareScreen() && (
        <button
          type="button"
          className={sharing ? 'room-control on' : 'room-control'}
          aria-pressed={sharing}
          aria-label={t('communities.shareScreen')}
          title={sharing ? t('communities.stopSharing') : t('communities.shareYourScreen')}
          onClick={() => void toggleScreenShare()}
        >
          <Icon name="screen" />
        </button>
      )}
      <button
        type="button"
        className="room-control leave"
        aria-label={leaveLabel ?? t('communities.leaveTheRoom')}
        title={t('communities.leave')}
        onClick={endCall}
      >
        <Icon name="leave" />
      </button>
    </div>
  )
}
