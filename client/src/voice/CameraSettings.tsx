// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { BlurError, canBlur } from './backgroundBlur'
import { openCamera, type OpenedCamera } from './openCamera'
import { updateVoiceSettings, useVoiceSettings } from './settings'

/**
 * The camera for calls and a preview (ADR 0044). The preview opens the camera
 * only when asked (its light comes on) and closes with the panel. It is
 * mirrored, as the user sees themselves in a call.
 */
export function CameraSettings({
  devices,
  onAllowed,
}: {
  devices: MediaDeviceInfo[]
  /** Device names show only after a permission: reload them. */
  onAllowed: () => void
}) {
  const { t } = useTranslation()
  const { cameraId, cameraBlur } = useVoiceSettings()
  const [preview, setPreview] = useState<OpenedCamera>()
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string>()
  const video = useRef<HTMLVideoElement>(null)

  // A slower answer than a later question's is not shown.
  const asked = useRef(0)
  const able = canBlur()

  useEffect(() => {
    if (video.current) video.current.srcObject = preview ? new MediaStream([preview.track]) : null
    return () => preview?.stop()
  }, [preview])
  useEffect(
    () => () => {
      asked.current = -1
    },
    [],
  )

  async function startPreview(id = cameraId, blur = cameraBlur) {
    const turn = ++asked.current
    setProblem(undefined)
    setOpening(true)
    try {
      const camera = await openCamera({ deviceId: id, exact: true, width: 640, height: 360, blur })
      if (turn !== asked.current) return camera.stop()
      setPreview(camera)
      onAllowed()
    } catch (e) {
      if (turn !== asked.current) return
      setPreview(undefined)
      setProblem(
        t(e instanceof BlurError ? 'voice.theBlurCouldNotStart' : 'voice.theCameraCouldNotBe2'),
      )
    } finally {
      if (turn === asked.current) setOpening(false)
    }
  }

  function stopPreview() {
    asked.current++
    setOpening(false)
    setPreview(undefined)
  }

  function choose(id: string) {
    updateVoiceSettings({ cameraId: id })
    if (preview) void startPreview(id)
  }

  function chooseBlur(blur: boolean) {
    updateVoiceSettings({ cameraBlur: blur })
    if (preview) void startPreview(cameraId, blur)
  }

  const cameras = devices.filter(
    (d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default',
  )
  return (
    <>
      <label className="stack-label">
        {t('voice.camera')}
        <select value={cameraId} onChange={(e) => choose(e.target.value)}>
          <option value="">{t('voice.systemDefault')}</option>
          {cameras.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || t('voice.camera2', { value: i + 1 })}
            </option>
          ))}
        </select>
      </label>
      {preview && (
        <video
          ref={video}
          className="camera-preview camera-video mirrored"
          aria-label={t('voice.cameraPreview')}
          autoPlay
          playsInline
          muted
        />
      )}
      <div className="meter-row">
        {preview ? (
          <button type="button" className="secondary" onClick={stopPreview}>
            {t('voice.stopPreview')}
          </button>
        ) : (
          <button
            type="button"
            className="secondary"
            onClick={() => void startPreview()}
            disabled={opening}
          >
            {t('voice.previewCamera')}
          </button>
        )}
      </div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={cameraBlur}
          // Off can always be chosen: a wish this device cannot meet keeps the camera off.
          disabled={!able && !cameraBlur}
          onChange={(e) => chooseBlur(e.target.checked)}
        />
        {t('voice.blurMyBackground')}
      </label>
      <p className="muted">{t(able ? 'voice.blurHint' : 'voice.blurNeedsGraphics')}</p>
      {problem && <p className="problem">{problem}</p>}
      <p className="muted">{t('voice.yourCameraIsAlwaysOff')}</p>
    </>
  )
}
