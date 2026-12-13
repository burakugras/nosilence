// SPDX-License-Identifier: AGPL-3.0-only
import { useCallVerdicts } from '../keys/callIdentity'
import { VoiceStateIcons } from './VoiceStateIcons'
import { VerifiedShield } from '../keys/VerifyViews'
import { SoundBadge } from '../soundboard/SoundboardViews'
import { useState } from 'react'
import type { OnlineMember } from '../gateway/types'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { focusCamera, unfocusCamera, useCamera, useCameraVideos } from './camera'
import { CameraVideo } from './CameraVideo'
import { usePeopleAudio } from './peopleAudio'
import { PersonAudioCard } from './PersonAudioCard'
import { stopWatching, useScreenShare, viewersOf, watchScreen } from './screenShare'

/**
 * The people in the user's call as cards (ADR 0026, after Burak's test): who
 * speaks (a green frame), who is live, with "Watch stream" right on the card.
 * A click on someone else opens their volume (ADR 0024). A camera that is on
 * shows live on the card, received at its smallest layer and only while the
 * card is in view; a click shows it large above the chat (ADR 0044).
 *
 * In a room's scene (ADR 0071) the same cards sit around a table: `table`
 * places them on an ellipse; `inCall` false leaves out what needs the call
 * (watching a stream).
 */
export function VoiceCards({
  people,
  speaking,
  currentUserId,
  table = false,
  inCall = true,
}: {
  people: OnlineMember[]
  speaking: string[]
  currentUserId: string
  table?: boolean
  inCall?: boolean
}) {
  const { watching } = useScreenShare()
  const { focused } = useCamera()
  const videos = useCameraVideos()
  const audio = usePeopleAudio()
  const verdicts = useCallVerdicts()
  const [volumeFor, setVolumeFor] = useState<{ person: OnlineMember; anchor: HTMLElement } | null>(
    null,
  )
  // Those sharing first, so a stream is never below the fold; then cameras.
  const rank = (p: OnlineMember) => (p.screen_sharing ? 2 : 0) + (videos[p.id] ? 1 : 0)
  const ordered = [...people].sort((a, b) => rank(b) - rank(a))

  return (
    <>
      <ul
        className={table ? 'voice-cards table' : 'voice-cards'}
        aria-label={table ? 'Around the table' : 'In the call'}
      >
        {ordered.map((p, i) => {
          const me = p.id === currentUserId
          const talking = speaking.includes(p.id)
          const video = videos[p.id]
          const content = (
            <>
              {!video && (
                <span className="voice-card-avatar">
                  <Avatar id={p.id} name={p.display_name} size="large" avatar={p.avatar} />
                  {p.screen_sharing && <span className="live-pill voice-card-live">LIVE</span>}
                </span>
              )}
              <span className="voice-card-name">
                {p.display_name}
                {me && <span className="muted"> (you)</span>}
                {!me && verdicts.get(p.id) === 'verified' && (
                  <VerifiedShield name={p.display_name} />
                )}
              </span>
              {/* A sound effect they just played (ADR 0052). */}
              <SoundBadge identity={p.id} name={p.display_name} />
            </>
          )
          return (
            <li
              key={p.id}
              className={`voice-card${talking ? ' speaking' : ''}${video ? ' has-video' : ''}`}
              style={table ? seat(i, ordered.length) : undefined}
            >
              {video && (
                <button
                  type="button"
                  className={focused === p.id ? 'voice-card-video on-stage' : 'voice-card-video'}
                  aria-label={
                    focused === p.id
                      ? 'Close the large video'
                      : me
                        ? 'Show your camera large'
                        : `Show ${p.display_name}'s camera large`
                  }
                  aria-pressed={focused === p.id}
                  title={focused === p.id ? 'Shown large' : 'Show large'}
                  onClick={() => (focused === p.id ? unfocusCamera() : focusCamera(p.id))}
                >
                  <CameraVideo track={video} mirrored={me} />
                  {p.screen_sharing && <span className="live-pill voice-card-live">LIVE</span>}
                </button>
              )}
              <VoiceStateIcons person={p} className="voice-state voice-card-state" />
              {audio[p.id]?.muted && (
                <span
                  className="voice-card-muted"
                  role="img"
                  aria-label="Muted for you"
                  title="Muted for you"
                >
                  <Icon name="speakerOff" />
                </span>
              )}
              {me ? (
                <span className="voice-card-person">{content}</span>
              ) : (
                <button
                  type="button"
                  className="voice-card-person"
                  aria-haspopup="dialog"
                  title="Volume"
                  onClick={(e) => setVolumeFor({ person: p, anchor: e.currentTarget })}
                >
                  {content}
                </button>
              )}
              {talking && <span className="visually-hidden"> is speaking</span>}
              {p.screen_sharing && <ViewersLine viewers={viewersOf(people, p.id)} />}
              {p.screen_sharing &&
                !me &&
                inCall &&
                (watching === p.id ? (
                  <button
                    type="button"
                    className="secondary voice-card-watch"
                    onClick={stopWatching}
                  >
                    Stop watching
                  </button>
                ) : (
                  <button
                    type="button"
                    className="voice-card-watch"
                    aria-label={`Watch ${p.display_name}'s stream`}
                    onClick={() => {
                      unfocusCamera()
                      watchScreen(p.id)
                    }}
                  >
                    Watch stream
                  </button>
                ))}
            </li>
          )
        })}
      </ul>
      {volumeFor && (
        <Popover
          anchor={volumeFor.anchor}
          label={`${volumeFor.person.display_name}'s volume`}
          className="person-audio-popover"
          onClose={() => setVolumeFor(null)}
        >
          <PersonAudioCard person={volumeFor.person} />
        </Popover>
      )}
    </>
  )
}

/**
 * Where seat `i` of `count` is around the table (ADR 0071), as a share of the
 * table's ring: evenly round an ellipse, the first ones on either side of the
 * top (one person sits at the bottom, two at the sides).
 */
function seat(i: number, count: number) {
  const angle = ((-90 + 180 / count + (i * 360) / count) * Math.PI) / 180
  return {
    left: `${50 + 42 * Math.cos(angle)}%`,
    top: `${50 + 33 * Math.sin(angle)}%`,
  }
}

/** Who watches a sharer: a count and the first names (ADR 0026). */
function ViewersLine({ viewers }: { viewers: OnlineMember[] }) {
  const names = viewers.map((v) => v.display_name)
  const text =
    names.length === 0
      ? 'No one is watching yet'
      : names.length <= 3
        ? `Watching: ${names.join(', ')}`
        : `Watching: ${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
  return (
    <span className="voice-card-viewers" title={names.join(', ') || undefined}>
      <Icon name="eye" />
      <span className="count">{names.length}</span>
      <span className="text">{text}</span>
    </span>
  )
}
