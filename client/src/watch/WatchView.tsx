// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { open as openAttachment } from '../attachments/files'
import { Icon } from '../ui/Icon'
import { useControls } from '../voice/callState'
import { stopWatching, useScreenShare, useStreamSlot } from '../voice/screenShare'
import { useVoiceSettings } from '../voice/settings'
import { resizeStage, useStageShare } from '../voice/stage'
import { StreamSound } from '../voice/StreamView'
import {
  amHost,
  getWatch,
  DRIFT_S,
  hostChanged,
  hostPosition,
  openWatch,
  PAUSED_DRIFT_S,
  sameVideo,
  setHostPlayer,
  setWatchSrc,
  stopWatch,
  useWatch,
  type WatchSession,
} from './watchTogether'
import { formatLength, sourceName, videoLength } from './video'
import { useYouTubeAllowed } from './youtube'
import { YouTubeConsent, YouTubePlayer } from './YouTubeWatch'

/**
 * The video played together (ADR 0127), in the stream's place over the
 * page's main column. Rendered inside the call; a screen being watched takes
 * the place instead (the session goes on and is shown again after).
 */
export function WatchView() {
  const { t } = useTranslation()
  const watch = useWatch()
  const { watching } = useScreenShare()
  const slot = useStreamSlot()
  const box = useRef<HTMLElement>(null)
  const session = watch.session
  const host = amHost()
  const youTubeOk = useYouTubeAllowed()

  // The host's player must stay: watching a screen meanwhile is not possible.
  useEffect(() => {
    if (host && watching) stopWatching()
  }, [host, watching])

  const shown = !!session && slot && (host || (watch.open && !watching))
  useStageShare(slot)
  if (!shown || !session || !slot) return null

  const name = sourceName(session)
  const youtube = session.source.kind === 'youtube'
  // YouTube opens once the user agreed, now or before (ADR 0128).
  const opened = !!watch.src || (youtube && youTubeOk)
  return createPortal(
    <section
      className="stream-view watch-view"
      aria-label={t('watch.videoTogether', { name })}
      ref={box}
    >
      <header className="stream-view-header">
        <span className="watch-pill" aria-hidden="true">
          <Icon name="play" />
        </span>
        <strong>
          {name}
          <span className="watch-host">
            {host ? t('watch.youPlayIt') : t('watch.hostPlaysIt', { name: session.hostName })}
          </span>
        </strong>
        {!host && opened && <StreamSound />}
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
          aria-label={host ? t('watch.stopForEveryone') : t('watch.hide')}
          title={host ? t('watch.stopForEveryone') : t('watch.hide')}
          onClick={() => (host ? stopWatch() : openWatch(false))}
        >
          <Icon name="close" />
        </button>
      </header>
      {youtube ? (
        opened ? (
          <YouTubePlayer key={session.id} session={session} heardAt={watch.heardAt} host={host} />
        ) : (
          <YouTubeConsent session={session} host={host} />
        )
      ) : host && watch.src ? (
        <HostVideo src={watch.src} />
      ) : watch.src ? (
        <FollowingVideo src={watch.src} session={session} heardAt={watch.heardAt} />
      ) : (
        <ChooseVideo session={session} />
      )}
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

/** The host's own player, with the usual controls; its changes go to everyone. */
function HostVideo({ src }: { src: string }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLVideoElement>(null)
  const { deafened } = useControls()
  const [failed, setFailed] = useState(false)
  // Moving to another page puts up a new player: it carries on where the
  // video was, and says nothing until it got there.
  const ready = useRef(false)
  useEffect(() => {
    setHostPlayer(() => {
      const v = ref.current
      return v && ready.current ? { playing: !v.paused && !v.ended, position: v.currentTime } : null
    })
    return () => setHostPlayer(undefined)
  }, [])
  const resume = () => {
    const v = ref.current
    const { session, heardAt } = getWatch()
    if (!v || !session) return
    const at = hostPosition(session, heardAt)
    if (at > 0) v.currentTime = at
    ready.current = true
    if (session.playing) void v.play().catch(() => {})
  }
  if (failed) return <p className="watch-problem">{t('watch.cannotPlay')}</p>
  return (
    <video
      ref={ref}
      className="stream-video"
      src={src}
      controls
      muted={deafened}
      onLoadedMetadata={resume}
      onPlay={hostChanged}
      onPause={hostChanged}
      onSeeked={hostChanged}
      onEnded={hostChanged}
      onError={() => setFailed(true)}
    />
  )
}

/**
 * A viewer's player: no controls of its own, it follows the host. Further
 * than a second from the host's position (paused: a tenth), it jumps there.
 */
function FollowingVideo({
  src,
  session,
  heardAt,
}: {
  src: string
  session: WatchSession
  heardAt: number
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLVideoElement>(null)
  const { deafened } = useControls()
  const { streamVolume, streamMuted } = useVoiceSettings()
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    const follow = () => {
      if (v.readyState < 1) return
      const target = hostPosition(session, heardAt)
      const end = Number.isFinite(v.duration) ? v.duration : Infinity
      const allowed = session.playing ? DRIFT_S : PAUSED_DRIFT_S
      if (Math.abs(v.currentTime - target) > allowed) v.currentTime = Math.min(target, end)
      if (session.playing && v.paused && target < end) {
        v.play().then(
          () => setBlocked(false),
          () => setBlocked(true),
        )
      }
      if (!session.playing && !v.paused) v.pause()
    }
    follow()
    v.addEventListener('loadedmetadata', follow)
    return () => v.removeEventListener('loadedmetadata', follow)
  }, [session, heardAt])

  useEffect(() => {
    if (ref.current) ref.current.volume = streamVolume
  }, [streamVolume])

  if (failed) return <p className="watch-problem">{t('watch.cannotPlay')}</p>
  return (
    <div className="watch-player">
      <video
        ref={ref}
        className="stream-video"
        src={src}
        muted={deafened || streamMuted}
        onError={() => setFailed(true)}
      />
      {blocked && (
        <button
          type="button"
          className="primary watch-resume"
          onClick={() => {
            setBlocked(false)
            void ref.current?.play().catch(() => setBlocked(true))
          }}
        >
          <Icon name="play" />
          {t('watch.playAlong')}
        </button>
      )}
    </div>
  )
}

/** A viewer without the video yet: choose their copy, or open the sent one. */
function ChooseVideo({ session }: { session: WatchSession }) {
  const { t } = useTranslation()
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const source = session.source
  if (source.kind === 'youtube') return null

  async function chose(file: File) {
    if (source.kind !== 'file') return
    setProblem(null)
    const src = URL.createObjectURL(file)
    try {
      const length = await videoLength(src)
      if (!sameVideo(source, file, length)) {
        URL.revokeObjectURL(src)
        setProblem(
          t('watch.notTheSame', {
            yours: formatLength(length),
            theirs: formatLength(source.duration),
          }),
        )
        return
      }
      setWatchSrc(src, true)
    } catch {
      URL.revokeObjectURL(src)
      setProblem(t('watch.cannotPlay'))
    }
  }

  async function openSent() {
    if (source.kind !== 'attachment') return
    setBusy(true)
    setProblem(null)
    try {
      setWatchSrc(await openAttachment(source.meta), false)
    } catch {
      setProblem(t('watch.couldNotOpen'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="watch-choose">
      <Icon name="play" />
      {source.kind === 'file' ? (
        <>
          <p>
            {t('watch.playsFile', {
              name: session.hostName,
              file: source.name,
              length: formatLength(source.duration),
            })}
          </p>
          <p className="muted">{t('watch.chooseYourCopyHint')}</p>
          <input
            ref={input}
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void chose(file)
            }}
          />
          <button type="button" className="primary" onClick={() => input.current?.click()}>
            {t('watch.chooseYourCopy')}
          </button>
        </>
      ) : (
        <>
          <p>{t('watch.playsSent', { name: session.hostName, file: source.meta.name })}</p>
          <button type="button" className="primary" disabled={busy} onClick={() => void openSent()}>
            {busy ? t('watch.opening') : t('watch.watchAlong')}
          </button>
        </>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
