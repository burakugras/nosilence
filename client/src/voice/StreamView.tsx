// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import {
  isTrackReference,
  useConnectionState,
  useTracks,
  VideoTrack,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import {
  stopWatching,
  useCallPeople,
  useScreenShare,
  useStreamSlot,
  viewersOf,
} from './screenShare'
import { resizeStage, useStageShare } from './stage'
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
  const slot = useStreamSlot()
  const box = useRef<HTMLElement>(null)
  const screens = useTracks([Track.Source.ScreenShare], { onlySubscribed: false })
  const screen = screens.find((t) => t.participant.identity === watching)
  const people = useCallPeople()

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

  useStageShare(slot)

  if (!watching || !slot || !screen || !isTrackReference(screen)) return null
  const name = screen.participant.name || t('voice.someone')
  return createPortal(
    <section className="stream-view" aria-label={t('voice.sScreen', { name })} ref={box}>
      <header className="stream-view-header">
        <span className="live-pill" aria-hidden="true">
          {t('voice.live')}
        </span>
        <strong>{t('voice.sScreen', { name })}</strong>
        <Viewers viewers={viewersOf(people, watching)} />
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.fullScreen')}
          title={t('voice.fullScreen')}
          onClick={() => void box.current?.requestFullscreen?.().catch(() => {})}
        >
          <Icon name="fullscreen" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.stopWatching')}
          title={t('voice.stopWatching')}
          onClick={stopWatching}
        >
          <Icon name="close" />
        </button>
      </header>
      <VideoTrack trackRef={screen} className="stream-video" />
      {/* Drag to share the column between the stream and the chat. */}
      <div
        className="stream-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('voice.resizeTheStream')}
        title={t('voice.dragToResize')}
        onPointerDown={(e) => resizeStage(slot, e)}
      />
    </section>,
    slot,
  )
}
