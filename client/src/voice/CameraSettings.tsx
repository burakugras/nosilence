// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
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
  const { cameraId } = useVoiceSettings()
  const [preview, setPreview] = useState<MediaStream>()
  const [problem, setProblem] = useState<string>()
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (video.current) video.current.srcObject = preview ?? null
    return () => preview?.getTracks().forEach((t) => t.stop())
  }, [preview])

  async function startPreview(id = cameraId) {
    setProblem(undefined)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: id ? { exact: id } : undefined,
          width: { ideal: 640 },
          height: { ideal: 360 },
        },
      })
      setPreview(stream)
      onAllowed()
    } catch {
      setProblem(t('voice.theCameraCouldNotBe2'))
    }
  }

  function choose(id: string) {
    updateVoiceSettings({ cameraId: id })
    if (preview) void startPreview(id)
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
          <button type="button" className="link-button" onClick={() => setPreview(undefined)}>
            {t('voice.stopPreview')}
          </button>
        ) : (
          <button type="button" className="link-button" onClick={() => void startPreview()}>
            {t('voice.previewCamera')}
          </button>
        )}
      </div>
      {problem && <p className="problem">{problem}</p>}
      <p className="muted">{t('voice.yourCameraIsAlwaysOff')}</p>
    </>
  )
}
