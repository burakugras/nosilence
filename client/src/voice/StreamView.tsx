// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  isTrackReference,
  useConnectionState,
  useRoomContext,
  useTracks,
  VideoTrack,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icon'
import { InkLayer, InkTools } from './InkLayer'
import { firstPen, mayDraw, undoLine, useInk } from './streamInk'
import {
  stopWatching,
  useCallPeople,
  useScreenShare,
  useStageFloating,
  viewersOf,
} from './screenShare'
import { updateVoiceSettings, useVoiceSettings } from './settings'
import { StageFrame } from './StageFrame'
import { Viewers } from './Viewers'
import { Slider } from '../ui/Slider'

/**
 * The screen being watched (ADR 0026), over the page's main column. Rendered
 * inside the call (it needs the room) and placed in the page through a portal.
 * Only a watched screen is received: LiveKit sends video to an attached,
 * visible player only (adaptive stream).
 *
 * Large, it can be drawn on (ADR 0182). The one who shares may watch their own
 * stream too, to see what the others draw.
 */
export function StreamView() {
  const { t } = useTranslation()
  const { watching } = useScreenShare()
  const screens = useTracks([Track.Source.ScreenShare], { onlySubscribed: false })
  const screen = screens.find((t) => t.participant.identity === watching)
  const people = useCallPeople()
  const sounds = useTracks([Track.Source.ScreenShareAudio], { onlySubscribed: false })
  // One's own sound is not played back.
  const hasSound = sounds.some((t) => t.participant.identity === watching && !t.participant.isLocal)
  const self = useRoomContext().localParticipant.identity
  const floating = useStageFloating()
  useInk()
  const [pen, setPen] = useState<number>()
  const [drawingOn, setDrawingOn] = useState<string>()
  const may = !!watching && mayDraw(watching)
  const drawing = may && !floating && !!screen && drawingOn === watching

  // The person stopped sharing (or left): nothing left to watch. Counted only
  // once connected, then a few seconds more: someone who just joined to watch
  // (LIVE outside the call) is keyed and connected first, then gets the stream.
  const connected = useConnectionState() === ConnectionState.Connected
  const gone = !!watching && connected && !screen
  useEffect(() => {
    if (!gone) return
    const timer = window.setTimeout(stopWatching, watching === self ? 0 : 5000)
    return () => window.clearTimeout(timer)
  }, [gone, watching, self])

  // Escape puts the pen down, Ctrl+Z takes back the user's last line.
  useEffect(() => {
    if (!drawing) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]'))
        return
      if (e.key === 'Escape') setDrawingOn(undefined)
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') undoLine()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [drawing])

  if (!watching || !screen || !isTrackReference(screen)) return null
  const name = screen.participant.name || t('voice.someone')
  const title = watching === self ? t('layout.yourStream2') : t('voice.sScreen', { name })
  const color = pen ?? firstPen()
  const drawLabel = !may
    ? watching === self
      ? t('voice.drawingIsOff')
      : t('voice.sharerTurnedDrawingOff', { name })
    : t('voice.drawOnIt')
  return (
    <StageFrame
      className={drawing ? 'inking' : undefined}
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
      extra={
        <button
          type="button"
          className="icon-button"
          aria-label={drawLabel}
          title={drawLabel}
          aria-pressed={drawing}
          disabled={!may}
          onClick={() => setDrawingOn(drawing ? undefined : watching)}
        >
          <Icon name="edit" />
        </button>
      }
      closeLabel={t('voice.stopWatching')}
      onClose={stopWatching}
      resizeLabel={t('voice.resizeTheStream')}
    >
      <VideoTrack trackRef={screen} className="stream-video" />
      <InkLayer on={watching} self={self} pen={drawing ? color : undefined} />
      {drawing && <InkTools pen={color} choose={setPen} />}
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
        <Slider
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
