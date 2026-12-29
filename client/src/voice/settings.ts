// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Voice settings of this device (ADR 0013): microphone, speaker, how the user
 * talks (voice activity or push-to-talk), the push-to-talk keys and the noise
 * suppression (ADR 0024) and the camera (ADR 0044). Kept in localStorage: they describe this machine's
 * hardware, not the account.
 */
import { useSyncExternalStore } from 'react'

export type TalkMode = 'voice' | 'push'

/**
 * Off: the microphone as it is. Standard: the browser's own suppression.
 * Strong: RNNoise on this device (voice/noiseFilter.ts), the browser's off.
 */
export type NoiseLevel = 'off' | 'standard' | 'strong'

/** Screen sharing (ADR 0026): smooth 720p or 1080p, or 1080p sharp enough to read. */
export type ShareQuality = 'smooth720' | 'smooth1080' | 'text1080'

/** How each quality is offered when sharing starts. */
const shareLabel = (quality: ShareQuality) => ({
  // Getters: the words follow the language at the time they are shown.
  get title() {
    return t(`voice.share_${quality}`)
  },
  get detail() {
    return t(`voice.shareDetail_${quality}`)
  },
})
export const SHARE_LABEL: Record<ShareQuality, { title: string; detail: string }> = {
  smooth720: shareLabel('smooth720'),
  smooth1080: shareLabel('smooth1080'),
  text1080: shareLabel('text1080'),
}

export const SHARE_QUALITY: Record<
  ShareQuality,
  {
    resolution: { width: number; height: number; frameRate: number }
    contentHint: 'motion' | 'detail'
    maxBitrate: number
  }
> = {
  smooth720: {
    resolution: { width: 1280, height: 720, frameRate: 30 },
    contentHint: 'motion',
    maxBitrate: 2_500_000,
  },
  smooth1080: {
    resolution: { width: 1920, height: 1080, frameRate: 30 },
    contentHint: 'motion',
    maxBitrate: 4_500_000,
  },
  text1080: {
    resolution: { width: 1920, height: 1080, frameRate: 5 },
    contentHint: 'detail',
    maxBitrate: 1_500_000,
  },
}

export type VoiceSettings = {
  /** Empty: the system default device. */
  microphoneId: string
  speakerId: string
  /** The camera for video in calls (ADR 0044); empty: the system default. */
  cameraId: string
  /** Others see the user's background blurred (ADR 0171). */
  cameraBlur: boolean
  mode: TalkMode
  /** Key ids (see `keyId`), all held together to talk. */
  pushKeys: string[]
  noise: NoiseLevel
  shareQuality: ShareQuality
  /** How loud a watched stream's sound plays (ADR 0126), 0 to 1. */
  streamVolume: number
  /** The watched stream's sound is off, its volume kept for later. */
  streamMuted: boolean
  /** Who watches the user's stream may draw on it (ADR 0182). */
  streamDrawing: boolean
  /** Desktop: the stage goes to its own window when the app is minimised (ADR 0181). */
  stageByItself: boolean
  /** Minutes without a sign of the user before the microphone goes off (ADR 0134); 0: never. */
  awayAfter: AwayAfter
}

export const AWAY_CHOICES = [0, 5, 10, 30] as const
export type AwayAfter = (typeof AWAY_CHOICES)[number]

export const DEFAULT_SETTINGS: VoiceSettings = {
  microphoneId: '',
  speakerId: '',
  cameraId: '',
  cameraBlur: false,
  mode: 'voice',
  pushKeys: ['Ctrl', 'Shift'],
  noise: 'standard',
  shareQuality: 'smooth720',
  streamVolume: 1,
  streamMuted: false,
  streamDrawing: true,
  stageByItself: false,
  awayAfter: 10,
}

export const MAX_PUSH_KEYS = 3

/**
 * Microphone processing in calls and in the settings test (same sound). The
 * browser's suppression stays off under RNNoise: one cleaner, not two.
 */
export const captureFor = (noise: NoiseLevel) => ({
  echoCancellation: true,
  noiseSuppression: noise === 'standard',
  autoGainControl: true,
})

const STORAGE_KEY = 'nosilence.voice-settings'

const MODIFIERS: Record<string, string> = { Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt' }
const CODE = /^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-2])|Space)$/

/**
 * The id of a key we support for push-to-talk, or undefined. Modifiers count
 * on either side (left or right Ctrl). The desktop app maps the same ids to
 * Windows virtual keys (desktop/src/ptt.rs).
 */
export function keyId(event: Pick<KeyboardEvent, 'key' | 'code'>): string | undefined {
  if (MODIFIERS[event.key]) return MODIFIERS[event.key]
  return CODE.test(event.code) ? event.code : undefined
}

/** Mouse side buttons (back and forward), usable while the window is focused. */
export function mouseId(button: number): string | undefined {
  return button === 3 ? 'Mouse4' : button === 4 ? 'Mouse5' : undefined
}

const ORDER = ['Ctrl', 'Shift', 'Alt']

/** Modifiers first, in a fixed order, so "Shift + Ctrl" and "Ctrl + Shift" are the same. */
export function normalizeKeys(keys: string[]): string[] {
  const unique = [...new Set(keys)]
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length)
  return unique.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_PUSH_KEYS)
}

/** "Ctrl + Shift", "Ctrl + V", "F8", "Mouse 4". */
export function formatKeys(keys: string[]): string {
  const label = (k: string) =>
    k.startsWith('Key')
      ? k.slice(3)
      : k.startsWith('Digit')
        ? k.slice(5)
        : k.startsWith('Mouse')
          ? t('voice.mouse', { value: k.slice(5) })
          : k
  return keys.map(label).join(' + ')
}

const isKey = (k: unknown): k is string =>
  typeof k === 'string' && (ORDER.includes(k) || CODE.test(k) || k === 'Mouse4' || k === 'Mouse5')

function read(): VoiceSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<VoiceSettings>
    if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS
    const keys = Array.isArray(raw.pushKeys) ? normalizeKeys(raw.pushKeys.filter(isKey)) : []
    return {
      microphoneId: typeof raw.microphoneId === 'string' ? raw.microphoneId : '',
      speakerId: typeof raw.speakerId === 'string' ? raw.speakerId : '',
      cameraId: typeof raw.cameraId === 'string' ? raw.cameraId : '',
      cameraBlur: raw.cameraBlur === true,
      mode: raw.mode === 'push' ? 'push' : 'voice',
      pushKeys: keys.length > 0 ? keys : DEFAULT_SETTINGS.pushKeys,
      noise: raw.noise === 'off' || raw.noise === 'strong' ? raw.noise : 'standard',
      shareQuality:
        raw.shareQuality === 'smooth1080' || raw.shareQuality === 'text1080'
          ? raw.shareQuality
          : 'smooth720',
      streamVolume:
        typeof raw.streamVolume === 'number' && Number.isFinite(raw.streamVolume)
          ? Math.min(1, Math.max(0, raw.streamVolume))
          : 1,
      streamMuted: raw.streamMuted === true,
      streamDrawing: raw.streamDrawing !== false,
      stageByItself: raw.stageByItself === true,
      awayAfter: AWAY_CHOICES.includes(raw.awayAfter as AwayAfter)
        ? (raw.awayAfter as AwayAfter)
        : DEFAULT_SETTINGS.awayAfter,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

let current: VoiceSettings | undefined
const listeners = new Set<() => void>()

export function getVoiceSettings(): VoiceSettings {
  current ??= read()
  return current
}

export function updateVoiceSettings(change: Partial<VoiceSettings>) {
  current = { ...getVoiceSettings(), ...change }
  if (change.pushKeys) current.pushKeys = normalizeKeys(change.pushKeys)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Private windows may refuse storage; the settings still apply until reload.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The settings, re-rendering when they change (also in an ongoing call). */
export function useVoiceSettings(): VoiceSettings {
  return useSyncExternalStore(subscribe, getVoiceSettings)
}

/** Tests only: forget the cached settings. */
export function resetVoiceSettingsForTests() {
  current = undefined
}
