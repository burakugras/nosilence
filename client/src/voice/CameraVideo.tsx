// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'
import type { VideoTrack } from 'livekit-client'

/**
 * A camera video (ADR 0044). Attaching a received video to a visible element
 * is what makes LiveKit download it, at the layer that fits the element's
 * size (adaptive stream); a hidden or detached one costs nothing. The user's
 * own video is mirrored, as in a mirror; others see it as it is.
 */
export function CameraVideo({
  track,
  mirrored = false,
  className,
}: {
  track: VideoTrack
  mirrored?: boolean
  className?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    track.attach(el)
    return () => {
      track.detach(el)
    }
  }, [track])
  return (
    <video
      ref={ref}
      className={
        mirrored ? `camera-video mirrored ${className ?? ''}` : `camera-video ${className ?? ''}`
      }
      autoPlay
      playsInline
      muted
    />
  )
}
