// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useState } from 'react'
import { isDesktop } from '../platform'
import { CameraSettings } from './CameraSettings'
import { LevelMeter } from './LevelMeter'
import { canFilterNoise, filterNoise, type NoiseFilter } from './noiseFilter'
import {
  captureFor,
  formatKeys,
  keyId,
  MAX_PUSH_KEYS,
  mouseId,
  normalizeKeys,
  updateVoiceSettings,
  useVoiceSettings,
  type NoiseLevel,
  type ShareQuality,
  type TalkMode,
} from './settings'

const SHARE_QUALITIES: [ShareQuality, string][] = [
  ['smooth720', 'Smooth 720p (30 frames a second)'],
  ['smooth1080', 'Smooth 1080p (30 frames a second, needs a fast connection)'],
  ['text1080', 'Sharp 1080p for text and code (5 frames a second)'],
]

const NOISE_LEVELS: [NoiseLevel, string][] = [
  ['off', 'Off: your microphone as it is'],
  ['standard', "Standard: the browser's noise suppression"],
  ['strong', 'Strong: also removes keyboard clicks, fans and street noise'],
]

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
          setMessage('Strong noise suppression could not start here.')
          return undefined
        })
      setTest({ microphone, filter })
      // Device names are only visible after the user allowed the microphone.
      loadDevices()
    } catch {
      setMessage('The microphone could not be opened. Check that the browser may use it.')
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
    d.label || `${d.kind === 'audioinput' ? 'Microphone' : 'Speaker'} ${i + 1}`
  const meterTrack = liveTrack ?? test?.filter?.track ?? test?.microphone

  return (
    <div className="voice-settings stack-form">
      <label className="stack-label">
        Microphone
        <select value={settings.microphoneId} onChange={(e) => chooseMicrophone(e.target.value)}>
          <option value="">System default</option>
          {inputs
            .filter((d) => d.deviceId && d.deviceId !== 'default')
            .map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {label(d, i)}
              </option>
            ))}
        </select>
      </label>
      {unnamed && (
        <p className="muted">Test the microphone once to see the names of your devices.</p>
      )}

      <div className="meter-row">
        <LevelMeter track={meterTrack} />
        {!liveTrack &&
          (test ? (
            <button type="button" className="link-button" onClick={() => setTest(undefined)}>
              Stop test
            </button>
          ) : (
            <button type="button" className="link-button" onClick={() => void startTest()}>
              Test microphone
            </button>
          ))}
      </div>

      <fieldset>
        <legend>Noise suppression</legend>
        {NOISE_LEVELS.map(([level, text]) => (
          <label key={level} className="radio-label">
            <input
              type="radio"
              name="noise"
              value={level}
              checked={settings.noise === level}
              disabled={level === 'strong' && !canFilterNoise()}
              onChange={() => chooseNoise(level)}
            />
            {text}
          </label>
        ))}
        <p className="muted">
          Strong runs RNNoise on this device: your voice is cleaned before it is encrypted.
        </p>
        {noiseFailed && settings.noise === 'strong' && (
          <p className="muted">
            Strong could not start on this device; Standard is used in this call.
          </p>
        )}
      </fieldset>

      {canChooseSpeaker() ? (
        <label className="stack-label">
          Speaker
          <select
            value={settings.speakerId}
            onChange={(e) => updateVoiceSettings({ speakerId: e.target.value })}
          >
            <option value="">System default</option>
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
        <p className="muted">This browser always plays calls on the system speaker.</p>
      )}

      <CameraSettings devices={devices} onAllowed={loadDevices} />

      <fieldset>
        <legend>Screen sharing</legend>
        {SHARE_QUALITIES.map(([quality, text]) => (
          <label key={quality} className="radio-label">
            <input
              type="radio"
              name="share-quality"
              value={quality}
              checked={settings.shareQuality === quality}
              onChange={() => updateVoiceSettings({ shareQuality: quality })}
            />
            {text}
          </label>
        ))}
        <p className="muted">Used the next time you share your screen.</p>
      </fieldset>

      <fieldset>
        <legend>How you talk</legend>
        {(
          [
            ['voice', 'When I speak (voice activity)'],
            ['push', `Push to talk: hold ${formatKeys(settings.pushKeys)}`],
          ] as [TalkMode, string][]
        ).map(([mode, text]) => (
          <label key={mode} className="radio-label">
            <input
              type="radio"
              name="talk-mode"
              value={mode}
              checked={settings.mode === mode}
              onChange={() => updateVoiceSettings({ mode })}
            />
            {text}
          </label>
        ))}
        {settings.mode === 'push' && (
          <>
            <KeyCapture keys={settings.pushKeys} />
            <p className="muted">
              {isDesktop
                ? 'Works while other apps are in front; the keys keep working there too.'
                : 'In the browser it works while this tab is in front. The desktop app also works while you use other apps.'}
            </p>
          </>
        )}
      </fieldset>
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
          <strong>{combo.length > 0 ? formatKeys(combo) : 'Hold the new keys…'}</strong>{' '}
          <span className="muted">Release to save, Escape to cancel.</span>
        </>
      ) : (
        <>
          Keys: <kbd>{formatKeys(keys)}</kbd>{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setCombo([])
              setCapturing(true)
            }}
          >
            Change keys
          </button>
        </>
      )}
    </p>
  )
}
