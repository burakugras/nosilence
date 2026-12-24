// SPDX-License-Identifier: AGPL-3.0-only
/**
 * YouTube videos played together (ADR 0128). The video plays in YouTube's
 * embedded player on youtube-nocookie.com. We do not load YouTube's script
 * into the app: the player is driven by messages to its frame (the same
 * messages YouTube's own script sends), and it reports its state back.
 *
 * Opening the player connects the device to YouTube (Google), so each person
 * opens it themselves; "do not ask again" is kept on the device.
 */

import { useSyncExternalStore } from 'react'

export const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'

const ID = /^[A-Za-z0-9_-]{11}$/

/** A YouTube link's video id and start (seconds), or undefined. */
export function parseYouTube(text: string): { id: string; start: number } | undefined {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, first, second] = url.pathname.split('/')
    id =
      first === 'watch'
        ? url.searchParams.get('v')
        : ['shorts', 'embed', 'live'].includes(first)
          ? second
          : null
  }
  if (!id || !ID.test(id)) return undefined
  return { id, start: parseStart(url.searchParams.get('t') ?? url.searchParams.get('start')) }
}

/** "90", "90s", "1m30s", "1h2m3s" → seconds; anything else 0. */
function parseStart(t: string | null) {
  if (!t) return 0
  if (/^\d+$/.test(t)) return Number(t)
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t)
  if (!m || !m[0]) return 0
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
}

/** The player's address: controls for the host only; it waits for our commands. */
export function embedUrl(id: string, host: boolean) {
  const params = new URLSearchParams({
    enablejsapi: '1',
    origin: window.location.origin,
    playsinline: '1',
    rel: '0',
    controls: host ? '1' : '0',
    disablekb: host ? '0' : '1',
  })
  return `${YOUTUBE_ORIGIN}/embed/${id}?${params}`
}

export type YouTubeInfo = {
  /** -1 not started, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  state: number
  time: number
  title?: string
}

/**
 * Talks to one embedded player. Messages are taken only from that frame
 * and from YouTube's origin.
 */
export class YouTubeBridge {
  info: YouTubeInfo = { state: -1, time: 0 }
  /** When `info.time` was reported (ms). */
  infoAt = 0
  ready = false
  private timer: number | undefined
  private readonly onMessage: (e: MessageEvent) => void
  private readonly frame: HTMLIFrameElement
  private readonly onChange: (info: YouTubeInfo, ready: boolean) => void

  constructor(frame: HTMLIFrameElement, onChange: (info: YouTubeInfo, ready: boolean) => void) {
    this.frame = frame
    this.onChange = onChange
    this.onMessage = (e) => this.receive(e)
    window.addEventListener('message', this.onMessage)
    // The player answers once it is listening; asked until it does.
    this.timer = window.setInterval(() => this.post({ event: 'listening' }), 250)
  }

  private post(message: Record<string, unknown>) {
    this.frame.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: 1, channel: 'widget' }),
      YOUTUBE_ORIGIN,
    )
  }

  command(func: string, args: unknown[] = []) {
    this.post({ event: 'command', func, args })
  }

  private receive(e: MessageEvent) {
    if (e.origin !== YOUTUBE_ORIGIN || e.source !== this.frame.contentWindow) return
    let data: { event?: string; info?: unknown }
    try {
      data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
    } catch {
      return
    }
    if (!data || typeof data !== 'object') return
    if (data.event === 'onReady' || data.event === 'initialDelivery') this.markReady()
    if (data.event === 'onStateChange' && typeof data.info === 'number') {
      this.markReady()
      this.info = { ...this.info, state: data.info }
    }
    if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
      this.markReady()
      const info = data.info as {
        playerState?: number
        currentTime?: number
        videoData?: { title?: string }
      }
      if (typeof info.currentTime === 'number') this.infoAt = Date.now()
      this.info = {
        state: typeof info.playerState === 'number' ? info.playerState : this.info.state,
        time: typeof info.currentTime === 'number' ? info.currentTime : this.info.time,
        title:
          typeof info.videoData?.title === 'string' && info.videoData.title
            ? info.videoData.title
            : this.info.title,
      }
    }
    this.onChange(this.info, this.ready)
  }

  /** Where the player is now: the last report plus the time since, while playing. */
  now(at = Date.now()) {
    return this.info.state === 1
      ? this.info.time + Math.max(0, at - this.infoAt) / 1000
      : this.info.time
  }

  /** Playing, or about to (buffering). */
  get playing() {
    return this.info.state === 1 || this.info.state === 3
  }

  private markReady() {
    if (this.ready) return
    this.ready = true
    window.clearInterval(this.timer)
  }

  close() {
    window.clearInterval(this.timer)
    window.removeEventListener('message', this.onMessage)
  }
}

const CONSENT_KEY = 'nosilence.youtube-allowed'
const consentListeners = new Set<() => void>()

/** The user said not to ask again before opening YouTube. */
export const youTubeAllowed = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === '1'
  } catch {
    return false
  }
}

/** "Do not ask again" (on), or ask again from now on (off, in Privacy). */
export function setYouTubeAllowed(on: boolean) {
  try {
    if (on) localStorage.setItem(CONSENT_KEY, '1')
    else localStorage.removeItem(CONSENT_KEY)
  } catch {
    // Asked again next time: fine.
  }
  consentListeners.forEach((l) => l())
}

export const allowYouTube = () => setYouTubeAllowed(true)

export const useYouTubeAllowed = () =>
  useSyncExternalStore((l) => {
    consentListeners.add(l)
    return () => {
      consentListeners.delete(l)
    }
  }, youTubeAllowed)
