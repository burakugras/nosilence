// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  isTrackReference,
  useConnectionState,
  useTracks,
  VideoTrack,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { useEffect } from 'react'
import { Icon } from '../ui/Icon'
import { stopWatching, useCallPeople, useScreenShare, viewersOf } from './screenShare'
import { updateVoiceSettings, useVoiceSettings } from './settings'
import { StageFrame } from './StageFrame'
import { Viewers } from './Viewers'

/**
 * The screen being watched (ADR 0026), over the page's main column. Rendered
 * inside the call (it needs the room) and placed in the page through a portal.
 * Only a watched screen is received: LiveKit sends video to an attached,
 * visible player only (adaptive stream).
 */
export function StreamView() {
  const { t } = useTranslation()
  const { watching } = useScreenShare()
  const screens = useTracks([Track.Source.ScreenShare], { onlySubscribed: false })
  const screen = screens.find((t) => t.participant.identity === watching)
  const people = useCallPeople()
  const sounds = useTracks([Track.Source.ScreenShareAudio], { onlySubscribed: false })
  const hasSound = sounds.some((t) => t.participant.identity === watching)

  // The person stopped sharing (or left): nothing left to watch. Counted only
  // once connected, then a few seconds more: someone who just joined to watch
  // (LIVE outside the call) is keyed and connected first, then gets the stream.
  const connected = useConnectionState() === ConnectionState.Connected
  const gone = !!watching && connected && !screen
  useEffect(() => {
    if (!gone) return
    const timer = window.setTimeout(stopWatching, 5000)
    return () => window.clearTimeout(timer)
  }, [gone])

  if (!watching || !screen || !isTrackReference(screen)) return null
  const name = screen.participant.name || t('voice.someone')
  const title = t('voice.sScreen', { name })
  return (
    <StageFrame
      label={title}
      mark={
        <span className="live-pill" aria-hidden="true">
          {t('voice.live')}
        </span>
      }
      title={title}
      sound={(short) => (
        <>
          {!short && <Viewers viewers={viewersOf(people, watching)} />}
          {hasSound && <StreamSound short={short} />}
        </>
      )}
      closeLabel={t('voice.stopWatching')}
      onClose={stopWatching}
      resizeLabel={t('voice.resizeTheStream')}
    >
      <VideoTrack trackRef={screen} className="stream-video" />
    </StageFrame>
  )
}

/**
 * The watched stream's sound (ADR 0126): on and off, and how loud, for this
 * user only; kept for the next stream. `short`: on and off alone.
 */
export function StreamSound({ short = false }: { short?: boolean }) {
  const { t } = useTranslation()
  const { streamVolume, streamMuted } = useVoiceSettings()
  const percent = Math.round(streamVolume * 100)
  const silent = streamMuted || streamVolume === 0
  const label = silent ? t('voice.turnOnStreamSound') : t('voice.turnOffStreamSound')
  return (
    <div className="stream-sound">
      <button
        type="button"
        className="icon-button"
        aria-label={label}
        title={label}
        aria-pressed={silent}
        onClick={() =>
          updateVoiceSettings(
            silent && streamVolume === 0
              ? { streamMuted: false, streamVolume: 1 }
              : { streamMuted: !streamMuted },
          )
        }
      >
        <Icon name={silent ? 'speakerOff' : 'speaker'} />
      </button>
      {!short && (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={streamMuted ? 0 : percent}
          aria-label={t('voice.streamVolume')}
          aria-valuetext={`${streamMuted ? 0 : percent}%`}
          onChange={(e) =>
            updateVoiceSettings({ streamVolume: Number(e.target.value) / 100, streamMuted: false })
          }
        />
      )}
    </div>
  )
}
