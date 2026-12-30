// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A microphone pulled out during a call (ADR 0194). LiveKit goes on with
 * another one when there is one; when there is none it mutes the track without
 * a word, and never opens it again. Here the user is told that nobody hears
 * them, and the microphone is opened as soon as there is one.
 */
import { RoomEvent, TrackEvent, type LocalAudioTrack, type Room } from 'livekit-client'
import { reportCall } from './callState'
import { getVoiceSettings } from './settings'

/** What is being sent: the cleaned sound under RNNoise, else the microphone. */
export const sentTrack = (mic: LocalAudioTrack) =>
  mic.getProcessor()?.processedTrack ?? mic.mediaStreamTrack

export type MicrophoneGuard = {
  /** The user means to be heard, or no longer. */
  open: (wanted: boolean) => void
  stop: () => void
}

export function guardMicrophone(room: Room, mic: LocalAudioTrack): MicrophoneGuard {
  let wanted = false
  let stopped = false
  let ended = false
  let lost = false

  const say = (isLost: boolean) => {
    if (stopped) return
    lost = isLost
    reportCall(isLost ? { micLost: true } : { micLost: false, micTrack: sentTrack(mic) })
  }

  const unmute = async () => {
    try {
      await mic.unmute()
    } catch {
      // The one it was set to is gone: whichever there is.
      await room.switchActiveDevice('audioinput', 'default', false)
      if (wanted && !stopped) await mic.unmute()
    }
  }

  const open = (want: boolean) => {
    wanted = want
    if (!want) return void mic.mute()
    void unmute().then(
      () => lost && !mic.isMuted && say(false),
      () => say(true),
    )
  }

  const onEnded = () => (ended = true)
  const onRestarted = () => {
    ended = false
    say(false)
  }
  // Muted after it ended, while the user means to talk: LiveKit found no other.
  const onMuted = () => {
    if (ended && wanted) say(true)
  }

  const onDevices = async () => {
    const there = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'audioinput',
    )
    if (stopped || there.length === 0) return
    // The one the user chose is back: it, and not its stand-in.
    const { microphoneId } = getVoiceSettings()
    if (
      microphoneId &&
      there.some((d) => d.deviceId === microphoneId) &&
      (await mic.getDeviceId(false)) !== microphoneId
    )
      await room.switchActiveDevice('audioinput', microphoneId).catch(() => {})
    if (stopped || !lost) return
    if (wanted) open(true)
    else say(false)
  }
  const devicesChanged = () => void onDevices().catch(() => {})

  mic.on(TrackEvent.Ended, onEnded)
  mic.on(TrackEvent.Restarted, onRestarted)
  mic.on(TrackEvent.Muted, onMuted)
  room.on(RoomEvent.MediaDevicesChanged, devicesChanged)

  return {
    open,
    stop: () => {
      stopped = true
      mic.off(TrackEvent.Ended, onEnded)
      mic.off(TrackEvent.Restarted, onRestarted)
      mic.off(TrackEvent.Muted, onMuted)
      room.off(RoomEvent.MediaDevicesChanged, devicesChanged)
    },
  }
}
