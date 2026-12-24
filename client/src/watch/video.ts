// SPDX-License-Identifier: AGPL-3.0-only
/** Small helpers for watching a video together (ADR 0127). */
import type { WatchSession } from './watchTogether'

/** "1:05:09" or "4:07". */
export function formatLength(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/**
 * A video's length, read from the file without playing it. Some WebM files
 * (as recorded in a browser) do not say their length; asking for a far
 * position makes the browser find it.
 */
export function videoLength(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    v.onerror = () => reject(new Error('not a playable video'))
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return resolve(v.duration)
      v.ondurationchange = () => {
        if (!Number.isFinite(v.duration)) return
        v.ondurationchange = null
        resolve(v.duration)
      }
      v.currentTime = Number.MAX_SAFE_INTEGER
    }
    v.src = src
  })
}

export const sourceName = (s: WatchSession) =>
  s.source.kind === 'file'
    ? s.source.name
    : s.source.kind === 'attachment'
      ? s.source.meta.name
      : s.source.title || 'YouTube'
