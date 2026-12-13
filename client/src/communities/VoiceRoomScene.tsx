// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A voice room as a scene (ADR 0071): the people in the room seated round a
 * table in the community's colours, in a lounge at night (ADR 0083); who
 * speaks pulsing, and the call's own controls in its header line. Above the
 * room's chat, on the voice channel's page; it folds to its header line.
 */
import { useState, type CSSProperties } from 'react'
import type { Channel } from '../api/communities'
import { FormMessage } from '../components/Field'
import { Icon } from '../ui/Icon'
import { markColors } from '../ui/colors'
import { endCall } from '../voice/call'
import { toggleDeafen, toggleMute, useCallState, useControls } from '../voice/callState'
import { toggleCamera, useCamera } from '../voice/camera'
import { toggleScreenShare, useScreenShare } from '../voice/screenShare'
import { seat } from '../voice/seats'
import { VoiceCards } from '../voice/VoiceCards'
import { useCommunity } from './communityContext'
import { RoomWalls, TableThings } from './RoomDecor'
import { useJoinVoice } from './useJoinVoice'

/** The empty seats' poufs, one colour after another. */
const POUFS = ['#38bdf8', '#34d399', '#e879f9', '#fbbf24', '#f472b6', '#a78bfa']

export function VoiceRoomScene({ channel }: { channel: Channel }) {
  const { community, live, currentUserId } = useCommunity()
  const { call, joining, message, joinChannel } = useJoinVoice(community)
  const { speaking } = useCallState()
  const [folded, setFolded] = useState(false)
  const here = live.online.filter((m) => m.voice_channel_id === channel.id)
  const inThisCall = call?.channel.id === channel.id
  const [table, rim] = markColors(community.id, community.color)
  const count = here.length === 1 ? '1 person here' : `${here.length} people here`
  // Empty chairs too, so an empty room still looks like a place to sit
  // (ADR 0083): at least six, one more than the people, at most twelve.
  const seats = Math.min(Math.max(6, here.length + 1), Math.max(12, here.length))

  return (
    <section
      className={folded ? 'room-scene folded' : 'room-scene'}
      aria-label={`Room: ${channel.name}`}
    >
      <div className="room-scene-head">
        {here.length > 0 && <span className="live-dot" aria-hidden="true" />}
        <strong>{here.length === 0 ? 'Nobody here yet' : count}</strong>
        {inThisCall && <span className="room-scene-you">You are here</span>}
        {inThisCall && <CallControls />}
        <button
          type="button"
          className="icon-button room-scene-fold"
          aria-expanded={!folded}
          aria-label={folded ? 'Show the room' : 'Hide the room'}
          title={folded ? 'Show the room' : 'Hide the room'}
          onClick={() => setFolded(!folded)}
        >
          <Icon name="chevron" />
        </button>
      </div>
      {!folded && (
        <>
          <div className="room-stage">
            <RoomWalls />
            <div className="room-ring">
              <div
                className="room-floor"
                aria-hidden="true"
                style={{ '--table': table, '--rim': rim } as CSSProperties}
              >
                <div className="room-rug" />
                {Array.from({ length: seats }, (_, i) =>
                  i < here.length ? null : (
                    <span
                      key={i}
                      className="room-chair"
                      style={
                        { ...seat(i, seats), '--pouf': POUFS[i % POUFS.length] } as CSSProperties
                      }
                    />
                  ),
                )}
                <div className="room-table">
                  <TableThings />
                </div>
              </div>
              {here.length > 0 && (
                <VoiceCards
                  people={here}
                  speaking={inThisCall ? speaking : []}
                  currentUserId={currentUserId}
                  table
                  seats={seats}
                  inCall={inThisCall}
                />
              )}
              {/* Not in this call: joining is a seat at the table. */}
              {!inThisCall && (
                <button
                  type="button"
                  className="room-join"
                  disabled={joining !== undefined}
                  onClick={() => void joinChannel(channel)}
                >
                  <Icon name="speaker" />
                  {joining === channel.id
                    ? 'Joining…'
                    : call
                      ? `Join here (leaves ${call.channel.name})`
                      : 'Join the room'}
                </button>
              )}
            </div>
          </div>
          <FormMessage reserve={false} text={message} />
        </>
      )}
    </section>
  )
}

/** Mute, deafen, camera, screen and leave: the call's controls, in the room's header. */
function CallControls() {
  const { muted, deafened } = useControls()
  const camera = useCamera()
  const { sharing } = useScreenShare()
  return (
    <div className="room-control-row" role="group" aria-label="Call controls">
      <button
        type="button"
        className={muted ? 'room-control off' : 'room-control'}
        aria-pressed={muted}
        aria-label="Mute"
        title={muted ? 'Unmute' : 'Mute'}
        onClick={toggleMute}
      >
        <Icon name={muted ? 'micOff' : 'mic'} />
      </button>
      <button
        type="button"
        className={deafened ? 'room-control off' : 'room-control'}
        aria-pressed={deafened}
        aria-label="Deafen"
        title={deafened ? 'Undeafen' : 'Deafen'}
        onClick={toggleDeafen}
      >
        <Icon name={deafened ? 'headphonesOff' : 'headphones'} />
      </button>
      <button
        type="button"
        className={camera.on ? 'room-control on' : 'room-control'}
        aria-pressed={camera.on}
        aria-label="Camera"
        title={camera.on ? 'Turn off camera' : 'Turn on camera'}
        onClick={() => void toggleCamera()}
      >
        <Icon name={camera.on ? 'camera' : 'cameraOff'} />
      </button>
      <button
        type="button"
        className={sharing ? 'room-control on' : 'room-control'}
        aria-pressed={sharing}
        aria-label="Share screen"
        title={sharing ? 'Stop sharing' : 'Share your screen'}
        onClick={() => void toggleScreenShare()}
      >
        <Icon name="screen" />
      </button>
      <button
        type="button"
        className="room-control leave"
        aria-label="Leave the room"
        title="Leave"
        onClick={endCall}
      >
        <Icon name="leave" />
      </button>
    </div>
  )
}
