// SPDX-License-Identifier: AGPL-3.0-only
import {
  isTrackReference,
  useConnectionState,
  useTracks,
  VideoTrack,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { useEffect, useRef, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import {
  stopWatching,
  useCallPeople,
  useScreenShare,
  useStreamSlot,
  viewersOf,
} from './screenShare'
import { Viewers } from './Viewers'

/**
 * The screen being watched (ADR 0026), over the page's main column. Rendered
 * inside the call (it needs the room) and placed in the page through a portal.
 * Only a watched screen is received: LiveKit sends video to an attached,
 * visible player only (adaptive stream).
 */
export function StreamView() {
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

  // The stream's share of the column: kept on this device, 25 % to 80 %.
  useEffect(() => {
    if (slot) slot.style.setProperty('--stream-share', `${readShare() * 100}%`)
  }, [slot])

  function resize(e: PointerEvent<HTMLDivElement>) {
    const main = slot?.parentElement
    if (!slot || !main) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const box = main.getBoundingClientRect()
    let share = readShare()
    const move = (m: globalThis.PointerEvent) => {
      share = Math.min(MAX_SHARE, Math.max(MIN_SHARE, (m.clientY - box.top) / box.height))
      slot.style.setProperty('--stream-share', `${share * 100}%`)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      try {
        localStorage.setItem(SHARE_KEY, String(share))
      } catch {
        // Not kept: fine for this session.
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  if (!watching || !slot || !screen || !isTrackReference(screen)) return null
  const name = screen.participant.name || 'Someone'
  return createPortal(
    <section className="stream-view" aria-label={`${name}'s screen`} ref={box}>
      <header className="stream-view-header">
        <span className="live-pill" aria-hidden="true">
          LIVE
        </span>
        <strong>{name}'s screen</strong>
        <Viewers viewers={viewersOf(people, watching)} />
        <button
          type="button"
          className="icon-button"
          aria-label="Full screen"
          title="Full screen"
          onClick={() => void box.current?.requestFullscreen?.().catch(() => {})}
        >
          <Icon name="fullscreen" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Stop watching"
          title="Stop watching"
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
        aria-label="Resize the stream"
        title="Drag to resize"
        onPointerDown={resize}
      />
    </section>,
    slot,
  )
}

const SHARE_KEY = 'nosilence.stream-share'
const MIN_SHARE = 0.25
const MAX_SHARE = 0.8

function readShare() {
  try {
    const v = Number(localStorage.getItem(SHARE_KEY))
    return v >= MIN_SHARE && v <= MAX_SHARE ? v : 0.55
  } catch {
    return 0.55
  }
}
