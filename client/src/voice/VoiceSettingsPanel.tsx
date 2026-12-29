// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { ChoiceCards, type Choice } from '../ui/ChoiceCards'
import { useCallback, useEffect, useState } from 'react'
import { isDesktop } from '../platform'
import { CameraSettings } from './CameraSettings'
import { LevelMeter } from './LevelMeter'
import { canFilterNoise, filterNoise, type NoiseFilter } from './noiseFilter'
import {
  AWAY_CHOICES,
  captureFor,
  formatKeys,
  keyId,
  MAX_PUSH_KEYS,
  mouseId,
  normalizeKeys,
  updateVoiceSettings,
  useVoiceSettings,
  type AwayAfter,
  type NoiseLevel,
  type ShareQuality,
  type TalkMode,
} from './settings'

const SHARE_QUALITIES = (['smooth720', 'smooth1080', 'text1080'] as const).map(
  (value): Choice<ShareQuality> => ({
    value,
    // Getters: the words follow the language at the time they are shown.
    get label() {
      return t(`voice.quality_${value}`)
    },
    get hint() {
      return t(`voice.qualityHint_${value}`)
    },
  }),
)

const NOISE_LEVELS = (['off', 'standard', 'strong'] as const).map((value): Choice<NoiseLevel> => ({
  value,
  get label() {
    return t(`voice.noise_${value}`)
  },
  get hint() {
    return t(`voice.noiseHint_${value}`)
  },
}))

/** The microphone test: the microphone, and RNNoise's output under Strong. */
type Test = { microphone: MediaStreamTrack; filter?: NoiseFilter }

/** The browser can send call audio to a chosen speaker (not in Safari). */
const canChooseSpeaker = () =>
  typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype

/**
 * Microphone, noise suppression (ADR 0024), speaker, camera (ADR 0044), how to talk and the
 * push-to-talk keys (ADR 0013). Used on the settings page and inside a call;
 * in a call `liveTrack` is the sound being sent, so the meter shows exactly
 * that, and `noiseFailed` says Strong could not start.
 */
export function VoiceSettingsPanel({
  liveTrack,
  noiseFailed = false,
}: {
  liveTrack?: MediaStreamTrack
  noiseFailed?: boolean
}) {
  const { t } = useTranslation()
  const settings = useVoiceSettings()
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [test, setTest] = useState<Test>()
  const [message, setMessage] = useState<string>()

  const loadDevices = useCallback(() => {
    navigator.mediaDevices
      ?.enumerateDevices()
      .then(setDevices)
      .catch(() => setDevices([]))
  }, [])

  useEffect(() => {
    loadDevices()
    navigator.mediaDevices?.addEventListener('devicechange', loadDevices)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', loadDevices)
  }, [loadDevices])

  // Stop the test when the panel closes or the call starts sending.
  useEffect(
    () => () => {
      test?.microphone.stop()
      void test?.filter?.stop()
    },
    [test],
  )

  /** The test hears what a call would send: same microphone, same suppression. */
  async function startTest(microphoneId = settings.microphoneId, noise = settings.noise) {
    setMessage(undefined)
    const level = noise === 'strong' && !canFilterNoise() ? 'standard' : noise
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...captureFor(level),
          deviceId: microphoneId ? { exact: microphoneId } : undefined,
        },
      })
      const microphone = stream.getAudioTracks()[0]
      let filter: NoiseFilter | undefined
      if (level === 'strong')
        filter = await filterNoise(microphone).catch(() => {
          setMessage(t('voice.strongNoiseSuppressionCouldNot'))
          return undefined
        })
      setTest({ microphone, filter })
      // Device names are only visible after the user allowed the microphone.
      loadDevices()
    } catch {
      setMessage(t('voice.theMicrophoneCouldNotBe'))
    }
  }

  function chooseMicrophone(id: string) {
    updateVoiceSettings({ microphoneId: id })
    if (test) void startTest(id)
  }

  function chooseNoise(noise: NoiseLevel) {
    updateVoiceSettings({ noise })
    if (test) void startTest(settings.microphoneId, noise)
  }

  const inputs = devices.filter((d) => d.kind === 'audioinput')
  const outputs = devices.filter((d) => d.kind === 'audiooutput')
  const unnamed = devices.length > 0 && devices.every((d) => !d.label)
  const label = (d: MediaDeviceInfo, i: number) =>
    d.label || t(d.kind === 'audioinput' ? 'voice.microphoneN' : 'voice.speakerN', { n: i + 1 })
  const meterTrack = liveTrack ?? test?.filter?.track ?? test?.microphone

  return (
    <div className="voice-settings stack-form">
      <label className="stack-label">
        {t('voice.microphone')}
        <select value={settings.microphoneId} onChange={(e) => chooseMicrophone(e.target.value)}>
          <option value="">{t('voice.systemDefault')}</option>
          {inputs
            .filter((d) => d.deviceId && d.deviceId !== 'default')
            .map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {label(d, i)}
              </option>
            ))}
        </select>
      </label>
      {unnamed && <p className="muted">{t('voice.testTheMicrophoneOnceTo')}</p>}

      <div className="meter-row">
        <LevelMeter track={meterTrack} />
        {!liveTrack &&
          (test ? (
            <button type="button" className="secondary" onClick={() => setTest(undefined)}>
              {t('voice.stopTest')}
            </button>
          ) : (
            <button type="button" className="secondary" onClick={() => void startTest()}>
              {t('voice.testMicrophone')}
            </button>
          ))}
      </div>

      <ChoiceCards
        legend={t('voice.noiseSuppression')}
        name="noise"
        choices={NOISE_LEVELS.map((c) =>
          c.value === 'strong' ? { ...c, disabled: !canFilterNoise() } : c,
        )}
        value={settings.noise}
        onChange={chooseNoise}
      >
        <p className="muted">{t('voice.strongRunsRnnoiseOnThis')}</p>
        {noiseFailed && settings.noise === 'strong' && (
          <p className="muted">{t('voice.strongCouldNotStartOn')}</p>
        )}
      </ChoiceCards>

      {canChooseSpeaker() ? (
        <label className="stack-label">
          {t('voice.speaker')}
          <select
            value={settings.speakerId}
            onChange={(e) => updateVoiceSettings({ speakerId: e.target.value })}
          >
            <option value="">{t('voice.systemDefault')}</option>
            {outputs
              .filter((d) => d.deviceId && d.deviceId !== 'default')
              .map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {label(d, i)}
                </option>
              ))}
          </select>
        </label>
      ) : (
        <p className="muted">{t('voice.thisBrowserAlwaysPlaysCalls')}</p>
      )}

      <CameraSettings devices={devices} onAllowed={loadDevices} />

      <ChoiceCards
        legend={t('voice.screenSharing')}
        name="share-quality"
        choices={SHARE_QUALITIES}
        value={settings.shareQuality}
        onChange={(shareQuality) => updateVoiceSettings({ shareQuality })}
      >
        <p className="muted">{t('voice.usedTheNextTimeYou')}</p>
      </ChoiceCards>

      {/* A browser opens such a window only after a click (ADR 0181). */}
      {isDesktop && (
        <>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.stageByItself}
              onChange={(e) => updateVoiceSettings({ stageByItself: e.target.checked })}
            />
            {t('voice.stageByItself')}
          </label>
          <p className="muted">{t('voice.stageByItselfHint')}</p>
        </>
      )}

      <ChoiceCards<TalkMode>
        legend={t('voice.howYouTalk')}
        name="talk-mode"
        choices={[
          {
            value: 'voice',
            label: t('voice.voiceActivity'),
            hint: t('voice.sentWheneverYouSpeak'),
          },
          {
            value: 'push',
            label: t('voice.pushToTalk'),
            hint: t('voice.sentWhileYouHold', { value: formatKeys(settings.pushKeys) }),
          },
        ]}
        value={settings.mode}
        onChange={(mode) => updateVoiceSettings({ mode })}
      >
        {settings.mode === 'push' && (
          <>
            <KeyCapture keys={settings.pushKeys} />
            <p className="muted">
              {isDesktop ? t('voice.worksWhileOtherAppsAre') : t('voice.inTheBrowserItWorks')}
            </p>
          </>
        )}
      </ChoiceCards>
      <label className="stack-label">
        {t('voice.muteMeWhenAway')}
        <select
          value={settings.awayAfter}
          onChange={(e) => updateVoiceSettings({ awayAfter: Number(e.target.value) as AwayAfter })}
        >
          {AWAY_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? t('voice.never') : t('voice.afterMinutes', { count: m })}
            </option>
          ))}
        </select>
        <span className="muted">{t('voice.awayHint')}</span>
      </label>
      {message && (
        <p className="form-message" role="alert">
          {message}
        </p>
      )}
    </div>
  )
}

/**
 * "Change keys": the user holds the new combination (up to three keys, for
 * example Ctrl + Shift, or a mouse side button) and releases it to save.
 */
function KeyCapture({ keys }: { keys: string[] }) {
  const { t } = useTranslation()
  const [capturing, setCapturing] = useState(false)
  const [combo, setCombo] = useState<string[]>([])

  useEffect(() => {
    if (!capturing) return
    const held = new Set<string>()
    let seen: string[] = []
    const press = (id: string | undefined, e: Event) => {
      e.preventDefault()
      if (!id || seen.length >= MAX_PUSH_KEYS) return
      held.add(id)
      if (!seen.includes(id)) seen = [...seen, id]
      setCombo(normalizeKeys(seen))
    }
    const release = (id: string | undefined) => {
      if (!id) return
      held.delete(id)
      if (held.size === 0 && seen.length > 0) {
        updateVoiceSettings({ pushKeys: seen })
        setCapturing(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && seen.length === 0) return setCapturing(false)
      press(keyId(e), e)
    }
    const onKeyUp = (e: KeyboardEvent) => release(keyId(e))
    const onMouseDown = (e: MouseEvent) => {
      const id = mouseId(e.button)
      if (id) press(id, e)
    }
    const onMouseUp = (e: MouseEvent) => release(mouseId(e.button))
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [capturing])

  return (
    <p className="key-capture" aria-live="polite">
      {capturing ? (
        <>
          <strong>{combo.length > 0 ? formatKeys(combo) : t('voice.holdTheNewKeys')}</strong>{' '}
          <span className="muted">{t('voice.releaseToSaveEscapeTo')}</span>
        </>
      ) : (
        <>
          {t('voice.keys')} <kbd>{formatKeys(keys)}</kbd>{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setCombo([])
              setCapturing(true)
            }}
          >
            {t('voice.changeKeys')}
          </button>
        </>
      )}
    </p>
  )
}
