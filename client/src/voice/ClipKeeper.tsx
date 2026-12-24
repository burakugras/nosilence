// SPDX-License-Identifier: AGPL-3.0-only
import { useLocalParticipant, useTracks } from '@livekit/components-react'
import { Track } from 'livekit-client'
import { useEffect } from 'react'
import { setClipSources, startClips, stopClips, type ClipSource } from './clips'
import { DEFAULT_AUDIO, usePeopleAudio } from './peopleAudio'
import { useScreenShare } from './screenShare'
import { useVoiceSettings } from './settings'

/**
 * Keeps the last 30 seconds of the call for a clip (ADR 0138): what the user
 * hears, as they hear it (each person at their volume, nobody while
 * deafened, the stream they watch), and their own microphone as sent.
 */
export function ClipKeeper({ deafened }: { deafened: boolean }) {
  const people = usePeopleAudio()
  const { watching } = useScreenShare()
  const { streamVolume, streamMuted } = useVoiceSettings()
  const { microphoneTrack } = useLocalParticipant()
  const tracks = useTracks([Track.Source.Microphone, Track.Source.ScreenShareAudio], {
    onlySubscribed: true,
  })

  useEffect(() => {
    startClips()
    return () => stopClips()
  }, [])

  const sources: ClipSource[] = []
  const mine = microphoneTrack?.track?.mediaStreamTrack
  if (mine) sources.push({ id: 'me', track: mine, gain: 1 })
  for (const t of tracks) {
    const track = t.publication.track?.mediaStreamTrack
    if (!track || t.participant.isLocal || t.publication.kind !== Track.Kind.Audio) continue
    const id = t.participant.identity
    if (t.source === Track.Source.ScreenShareAudio) {
      if (id !== watching) continue
      sources.push({
        id: `stream:${id}`,
        track,
        gain: deafened || streamMuted ? 0 : streamVolume,
      })
    } else {
      const audio = people[id] ?? DEFAULT_AUDIO
      sources.push({ id, track, gain: deafened || audio.muted ? 0 : audio.volume })
    }
  }
  const key = sources.map((s) => `${s.id}:${s.track.id}:${s.gain}`).join('|')
  useEffect(() => {
    setClipSources(sources)
    // The sources are rebuilt each time; `key` says when they changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}
