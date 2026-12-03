// SPDX-License-Identifier: AGPL-3.0-only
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
      setProblem('The camera could not be opened. Check that the browser may use it.')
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
        Camera
        <select value={cameraId} onChange={(e) => choose(e.target.value)}>
          <option value="">System default</option>
          {cameras.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Camera ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      {preview && (
        <video
          ref={video}
          className="camera-preview camera-video mirrored"
          aria-label="Camera preview"
          autoPlay
          playsInline
          muted
        />
      )}
      <div className="meter-row">
        {preview ? (
          <button type="button" className="link-button" onClick={() => setPreview(undefined)}>
            Stop preview
          </button>
        ) : (
          <button type="button" className="link-button" onClick={() => void startPreview()}>
            Preview camera
          </button>
        )}
      </div>
      {problem && <p className="problem">{problem}</p>}
      <p className="muted">
        Your camera is always off when you join a call. You see yourself mirrored; others see you as
        you are.
      </p>
    </>
  )
}
