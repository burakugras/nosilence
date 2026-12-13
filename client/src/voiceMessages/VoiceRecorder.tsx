// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t as translate } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icon'
import { clock, MAX_SECONDS, startRecording, type Recorder, type Recording } from './recorder'
import { VoicePlayer } from './VoicePlayer'

type Stage =
  | { name: 'starting' }
  | { name: 'recording' }
  | { name: 'preview'; recording: Recording; link: string }
  | { name: 'failed'; message: string }

/**
 * Recording a voice message in the composer's place (ADR 0046): the time, the
 * level, Cancel and Stop; then listen to it, delete it or send it. Escape
 * cancels. At three minutes it stops by itself.
 */
export function VoiceRecorder({
  onSend,
  onClose,
  start = startRecording,
}: {
  onSend: (recording: Recording) => void
  onClose: () => void
  start?: typeof startRecording
}) {
  const { t } = useTranslation()
  const [stage, setStage] = useState<Stage>({ name: 'starting' })
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const recorder = useRef<Recorder>(undefined)
  const stopping = useRef(false)

  async function stop() {
    const r = recorder.current
    if (!r || stopping.current) return
    stopping.current = true
    try {
      const recording = await r.stop()
      setStage({ name: 'preview', recording, link: URL.createObjectURL(recording.blob) })
    } catch {
      setStage({ name: 'failed', message: t('voiceMessages.nothingWasRecordedTryAgain') })
    }
  }
  const stopRef = useRef(stop)
  useEffect(() => {
    stopRef.current = stop
  })

  useEffect(() => {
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
      if (!stopping.current) recorder.current?.cancel()
    }
  }, [start])

  useEffect(() => {
    if (stage.name !== 'recording') return
    const timer = window.setInterval(() => {
      setElapsed(recorder.current?.elapsed() ?? 0)
      setLevel(recorder.current?.level() ?? 0)
    }, 100)
    return () => window.clearInterval(timer)
  }, [stage.name])

  const link = stage.name === 'preview' ? stage.link : undefined
  useEffect(
    () => () => {
      if (link) URL.revokeObjectURL(link)
    },
    [link],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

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
      onClick={onClose}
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
            load={() => Promise.resolve(stage.link)}
            duration={stage.recording.duration}
            peaks={stage.recording.peaks}
            label={t('voiceMessages.yourRecording')}
          />
          <button type="button" className="voice-send" onClick={() => onSend(stage.recording)}>
            {t('voiceMessages.send')}
          </button>
        </>
      )}
    </div>
  )
}
