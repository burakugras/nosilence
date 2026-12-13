// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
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
 * On a voice room's page (ADR 0083) the same cards stand larger, side by
 * side: `room`; `inCall` false leaves out what needs the call (watching a
 * stream).
 */
export function VoiceCards({
  people,
  speaking,
  currentUserId,
  room = false,
  inCall = true,
}: {
  people: OnlineMember[]
  speaking: string[]
  currentUserId: string
  room?: boolean
  inCall?: boolean
}) {
  const { t } = useTranslation()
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
        className={room ? 'voice-cards room' : 'voice-cards'}
        aria-label={room ? t('voice.inTheRoom') : t('voice.inTheCall')}
      >
        {ordered.map((p) => {
          const me = p.id === currentUserId
          const talking = speaking.includes(p.id)
          const video = videos[p.id]
          const content = (
            <>
              {!video && (
                <span className="voice-card-avatar">
                  <Avatar id={p.id} name={p.display_name} size="large" avatar={p.avatar} />
                  {p.screen_sharing && (
                    <span className="live-pill voice-card-live">{t('voice.live')}</span>
                  )}
                </span>
              )}
              <span className="voice-card-name">
                {p.display_name}
                {me && <span className="muted"> {t('voice.you2')}</span>}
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
            >
              {video && (
                <button
                  type="button"
                  className={focused === p.id ? 'voice-card-video on-stage' : 'voice-card-video'}
                  aria-label={
                    focused === p.id
                      ? t('voice.closeTheLargeVideo')
                      : me
                        ? t('voice.showYourCameraLarge')
                        : t('voice.showSCameraLarge', { displayName: p.display_name })
                  }
                  aria-pressed={focused === p.id}
                  title={focused === p.id ? t('voice.shownLarge') : t('voice.showLarge')}
                  onClick={() => (focused === p.id ? unfocusCamera() : focusCamera(p.id))}
                >
                  <CameraVideo track={video} mirrored={me} />
                  {p.screen_sharing && (
                    <span className="live-pill voice-card-live">{t('voice.live')}</span>
                  )}
                </button>
              )}
              <VoiceStateIcons person={p} className="voice-state voice-card-state" />
              {audio[p.id]?.muted && (
                <span
                  className="voice-card-muted"
                  role="img"
                  aria-label={t('voice.mutedForYou')}
                  title={t('voice.mutedForYou')}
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
                  title={t('voice.volume')}
                  onClick={(e) => setVolumeFor({ person: p, anchor: e.currentTarget })}
                >
                  {content}
                </button>
              )}
              {talking && <span className="visually-hidden"> {t('voice.isSpeaking')}</span>}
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
                    {t('voice.stopWatching')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="voice-card-watch"
                    aria-label={t('voice.watchSStream', { displayName: p.display_name })}
                    onClick={() => {
                      unfocusCamera()
                      watchScreen(p.id)
                    }}
                  >
                    {t('voice.watchStream')}
                  </button>
                ))}
            </li>
          )
        })}
      </ul>
      {volumeFor && (
        <Popover
          anchor={volumeFor.anchor}
          label={t('voice.sVolume', { displayName: volumeFor.person.display_name })}
          className="person-audio-popover"
          onClose={() => setVolumeFor(null)}
        >
          <PersonAudioCard person={volumeFor.person} />
        </Popover>
      )}
    </>
  )
}

/** Who watches a sharer: a count and the first names (ADR 0026). */
function ViewersLine({ viewers }: { viewers: OnlineMember[] }) {
  const { t } = useTranslation()
  const names = viewers.map((v) => v.display_name)
  const text =
    names.length === 0
      ? t('voice.noOneIsWatchingYet')
      : names.length <= 3
        ? t('voice.watching', { names: names.join(', ') })
        : t('voice.watchingMore', { names: names.slice(0, 3).join(', '), count: names.length - 3 })
  return (
    <span className="voice-card-viewers" title={names.join(', ') || undefined}>
      <Icon name="eye" />
      <span className="count">{names.length}</span>
      <span className="text">{text}</span>
    </span>
  )
}
