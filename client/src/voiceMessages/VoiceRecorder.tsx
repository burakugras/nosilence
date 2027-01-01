// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t as translate } from '../i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { holdPage } from '../communities/onTheWay'
import { Icon } from '../ui/Icon'
import { clock, MAX_SECONDS, startRecording, type Recorder, type Recording } from './recorder'
import { VoicePlayer } from './VoicePlayer'

/** Seconds: shorter than this was a slip, not a message. */
const WORTH_KEEPING = 1

type Stage =
  | { name: 'starting' }
  | { name: 'recording' }
  | { name: 'preview'; recording: Recording }
  | { name: 'failed'; message: string }

/**
 * Recording a voice message in the composer's place (ADR 0046): the time, the
 * level, Cancel and Stop; then listen to it, delete it or send it. Escape
 * cancels. At three minutes, or when the microphone is gone, it stops by itself.
 * Going elsewhere stops it too, and `onRecorded` keeps what was said; it comes
 * back as `recorded` (ADR 0206).
 */
export function VoiceRecorder({
  recorded,
  onRecorded,
  waiting = false,
  onSend,
  onClose,
  start = startRecording,
}: {
  /** One made before, to listen to, send or delete. */
  recorded?: Recording
  onRecorded?: (recording: Recording) => void
  /** Sending is off for now (slow mode). */
  waiting?: boolean
  onSend: (recording: Recording) => void
  onClose: () => void
  start?: typeof startRecording
}) {
  const { t } = useTranslation()
  const [stage, setStage] = useState<Stage>(
    recorded ? { name: 'preview', recording: recorded } : { name: 'starting' },
  )
  const [hasOne] = useState(!!recorded)
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const recorder = useRef<Recorder>(undefined)
  const stopping = useRef(false)
  // Cancelled, not merely left.
  const given = useRef(false)
  const keep = useRef(onRecorded)
  useEffect(() => {
    keep.current = onRecorded
  })
  useEffect(holdPage, [])

  async function stop() {
    const r = recorder.current
    if (!r || stopping.current) return
    stopping.current = true
    try {
      const recording = await r.stop()
      if (given.current) return
      keep.current?.(recording)
      setStage({ name: 'preview', recording })
    } catch {
      setStage({ name: 'failed', message: t('voiceMessages.nothingWasRecordedTryAgain') })
    }
  }
  const stopRef = useRef(stop)
  useEffect(() => {
    stopRef.current = stop
  })

  useEffect(() => {
    if (hasOne) return
    let cancelled = false
    start(() => void stopRef.current())
      .then((r) => {
        if (cancelled) return r.cancel()
        recorder.current = r
        setStage({ name: 'recording' })
      })
      .catch(() => {
        if (!cancelled)
          setStage({
            name: 'failed',
            // The module's t: a language change must not start recording again.
            message: translate('voiceMessages.theMicrophoneCouldNotBe'),
          })
      })
    return () => {
      cancelled = true
      const r = recorder.current
      if (!r || stopping.current) return
      stopping.current = true
      if (given.current || r.elapsed() < WORTH_KEEPING) return r.cancel()
      r.stop().then(
        (recording) => keep.current?.(recording),
        () => undefined,
      )
    }
  }, [start, hasOne])

  useEffect(() => {
    if (stage.name !== 'recording') return
    const timer = window.setInterval(() => {
      setElapsed(recorder.current?.elapsed() ?? 0)
      setLevel(recorder.current?.level() ?? 0)
    }, 100)
    return () => window.clearInterval(timer)
  }, [stage.name])

  const link = useRef<string>(undefined)
  useEffect(
    () => () => {
      if (link.current) URL.revokeObjectURL(link.current)
      link.current = undefined
    },
    [],
  )

  const close = useCallback(() => {
    given.current = true
    onClose()
  }, [onClose])

  // Escape gives up what is being recorded, not what is made already.
  const made = stage.name === 'preview'
  useEffect(() => {
    if (made) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, made])

  const discard = (
    <button
      type="button"
      className="icon-button voice-discard"
      aria-label={
        stage.name === 'preview'
          ? t('voiceMessages.deleteTheRecording')
          : t('voiceMessages.cancelRecording')
      }
      title={stage.name === 'preview' ? t('voiceMessages.delete') : t('voiceMessages.cancel')}
      onClick={close}
    >
      <Icon name="trash" />
    </button>
  )

  return (
    <div className="voice-recorder" role="group" aria-label={t('voiceMessages.voiceMessage')}>
      {discard}
      {stage.name === 'starting' && (
        <span className="muted">{t('voiceMessages.openingTheMicrophone')}</span>
      )}
      {stage.name === 'failed' && (
        <span className="voice-recorder-problem" role="alert">
          {stage.message}
        </span>
      )}
      {stage.name === 'recording' && (
        <>
          <span className="voice-rec-dot" aria-hidden="true" />
          <span
            className="voice-rec-time"
            role="timer"
            aria-label={t('voiceMessages.recordingTime')}
          >
            {clock(elapsed)} <span className="muted">/ {clock(MAX_SECONDS)}</span>
          </span>
          <span className="voice-rec-level" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.max(0.02, level)})` }} />
          </span>
          <button
            type="button"
            className="voice-rec-stop"
            aria-label={t('voiceMessages.stopRecording')}
            onClick={() => void stop()}
          >
            <Icon name="stop" />
            {t('voiceMessages.stop')}
          </button>
        </>
      )}
      {stage.name === 'preview' && (
        <>
          <VoicePlayer
            load={async () => (link.current ??= URL.createObjectURL(stage.recording.blob))}
            duration={stage.recording.duration}
            peaks={stage.recording.peaks}
            label={t('voiceMessages.yourRecording')}
          />
          <button
            type="button"
            className="voice-send"
            disabled={waiting}
            onClick={() => onSend(stage.recording)}
          >
            {t('voiceMessages.send')}
          </button>
        </>
      )}
    </div>
  )
}
