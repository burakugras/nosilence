// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icon'
import { useControls } from '../voice/callState'
import { useVoiceSettings } from '../voice/settings'
import {
  DRIFT_S,
  getWatch,
  hostChanged,
  hostPosition,
  setHostPlayer,
  setSourceTitle,
  setWatchSrc,
  type WatchSession,
} from './watchTogether'
import { allowYouTube, embedUrl, YouTubeBridge, type YouTubeInfo } from './youtube'

/** A jump in the host's player bigger than this is a seek, told at once. */
const SEEK_S = 1.5

/**
 * Asks before the player loads (ADR 0128): opening it connects the device
 * to YouTube. "Do not ask again" is kept on this device.
 */
export function YouTubeConsent({ session, host }: { session: WatchSession; host: boolean }) {
  const { t } = useTranslation()
  const [remember, setRemember] = useState(false)
  return (
    <div className="watch-choose">
      <Icon name="play" />
      <p>
        {host ? t('watch.youPlayYouTube') : t('watch.playsYouTube', { name: session.hostName })}
      </p>
      <p className="muted">{t('watch.youTubePrivacy')}</p>
      <label className="checkbox">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        {t('watch.doNotAskAgain')}
      </label>
      <button
        type="button"
        className="primary"
        onClick={() => {
          if (remember) allowYouTube()
          setWatchSrc('youtube', false)
        }}
      >
        {t('watch.openYouTube')}
      </button>
    </div>
  )
}

/**
 * YouTube's player, driven by messages (ADR 0128). The host's has YouTube's
 * controls and its changes go to everyone; a viewer's has none and follows
 * the host, like a file (ADR 0127).
 */
export function YouTubePlayer({
  session,
  heardAt,
  host,
}: {
  session: WatchSession
  heardAt: number
  host: boolean
}) {
  const { t } = useTranslation()
  const frame = useRef<HTMLIFrameElement>(null)
  const bridge = useRef<YouTubeBridge | null>(null)
  const [ready, setReady] = useState(false)
  const { deafened } = useControls()
  const { streamVolume, streamMuted } = useVoiceSettings()
  const id = session.source.kind === 'youtube' ? session.source.id : ''
  // The address is fixed for this player: later sessions' messages must not reload it.
  const [src] = useState(() => embedUrl(id, host))

  useEffect(() => {
    const el = frame.current
    if (!el) return
    let restored = false
    let last: YouTubeInfo | undefined
    let lastAt = 0
    const b = new YouTubeBridge(el, (info, isReady) => {
      setReady(isReady)
      if (!host || !isReady) return
      if (!restored) {
        // A new player (first, or after moving page): to where the video is.
        restored = true
        const { session: s, heardAt: at } = getWatch()
        if (s) {
          b.command('seekTo', [hostPosition(s, at), true])
          b.command(s.playing ? 'playVideo' : 'pauseVideo')
        }
        return
      }
      if (info.title) setSourceTitle(info.title)
      const wasPlaying = last ? last.state === 1 || last.state === 3 : undefined
      const expected = last
        ? last.state === 1
          ? last.time + (Date.now() - lastAt) / 1000
          : last.time
        : 0
      const jumped = !!last && Math.abs(info.time - expected) > SEEK_S
      const changed = wasPlaying !== undefined && wasPlaying !== b.playing
      last = info
      lastAt = Date.now()
      if (changed || jumped || info.state === 0) hostChanged()
    })
    bridge.current = b
    if (host) {
      setHostPlayer(() => (b.ready && restored ? { playing: b.playing, position: b.now() } : null))
    }
    return () => {
      b.close()
      bridge.current = null
      if (host) setHostPlayer(undefined)
    }
  }, [host])

  // A viewer follows the host on every message.
  useEffect(() => {
    const b = bridge.current
    if (host || !ready || !b) return
    const target = hostPosition(session, heardAt)
    if (Math.abs(b.now() - target) > DRIFT_S) b.command('seekTo', [target, true])
    if (session.playing && !b.playing) b.command('playVideo')
    if (!session.playing && b.playing) b.command('pauseVideo')
  }, [host, ready, session, heardAt])

  // Sound: the stream volume for viewers (ADR 0126); deafened, nobody hears it.
  useEffect(() => {
    const b = bridge.current
    if (!ready || !b) return
    if (!host) b.command('setVolume', [Math.round(streamVolume * 100)])
    b.command(deafened || (!host && streamMuted) ? 'mute' : 'unMute')
  }, [ready, host, deafened, streamVolume, streamMuted])

  return (
    <iframe
      ref={frame}
      className="stream-video watch-youtube"
      src={src}
      title={t('watch.youTubePlayer')}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-presentation"
      // A viewer cannot click the video itself: the host decides.
      style={host ? undefined : { pointerEvents: 'none' }}
    />
  )
}
