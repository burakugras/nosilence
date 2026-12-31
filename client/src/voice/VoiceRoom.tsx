// SPDX-License-Identifier: AGPL-3.0-only
import { play } from '../sounds/sounds'
import {
  AudioTrack,
  LiveKitRoom,
  useConnectionState,
  useRoomContext,
  useTracks,
} from '@livekit/components-react'
import {
  AudioPresets,
  ConnectionState,
  createLocalAudioTrack,
  LocalVideoTrack,
  isE2EESupported,
  LocalAudioTrack,
  RemoteAudioTrack,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type Participant,
  type VideoTrack,
} from 'livekit-client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { VoiceJoin } from '../api/voice'
import { MlsKeyProvider } from '../e2ee/keyProvider'
import { attachSoundboard, receiveSound, SOUND_TOPIC } from '../soundboard/soundboard'
import { loadMls } from '../e2ee/mls'
import { VoiceSession } from '../e2ee/session'
import { openVoiceTopic } from '../gateway/phoenixGateway'
import {
  attachWatch,
  receiveWatch,
  someoneJoined,
  someoneLeft,
  WATCH_TOPIC,
} from '../watch/watchTogether'
import { WatchView } from '../watch/WatchView'
import { BoardView } from '../board/BoardView'
import { ClipKeeper } from './ClipKeeper'
import {
  attachInk,
  INK_TOPIC,
  receiveInk,
  reportOwnShare,
  someoneJoinedInk,
  someoneLeftInk,
} from './streamInk'
import { attachClipNotice, CLIP_TOPIC, receiveClipNotice } from './clips'
import { toast } from '../ui/toasts'
import { Guard } from '../ui/Guard'
import { t as translate } from '../i18n'
import {
  attachBoard,
  BOARD_TOPIC,
  receiveBoard,
  rolesChanged,
  someoneJoinedBoard,
  someoneLeftBoard,
} from '../board/board'
import { listMembers } from '../api/communities'
import type { OpenVoiceTopic } from '../gateway/types'
import { beforeQuit } from '../platform'
import { CallQuality, sendCallReport } from './callReport'
import { brokeOff, patient, watchVoice } from './lostVoice'
import { guardMicrophone, sentTrack, type MicrophoneGuard } from './lostMicrophone'
import { reportCall, resetCallState, useControls, type CallStatus } from './callState'
import {
  endCamera,
  reportCamera,
  reportCameraBusy,
  reportCameraVideos,
  setCameraHandler,
} from './camera'
import { BlurError } from './backgroundBlur'
import { openCamera, type OpenedCamera } from './openCamera'
import { CameraStage } from './CameraStage'
import { watchPushToTalk } from './pushToTalk'
import { canFilterNoise, NoiseFilterProcessor } from './noiseFilter'
import { DEFAULT_AUDIO, usePeopleAudio } from './peopleAudio'
import {
  endScreenShare,
  reportSharing,
  reportSharingSound,
  setQualityHandler,
  setScreenShareHandler,
  getScreenShare,
  stopWatching,
  useScreenShare,
} from './screenShare'
import {
  captureFor,
  getVoiceSettings,
  SHARE_QUALITY,
  useVoiceSettings,
  type NoiseLevel,
  updateVoiceSettings,
} from './settings'
import { noteRoom, useRoomEnd } from './roomEnd'
import { StreamView } from './StreamView'
import { summariseInbound, type InboundAudioSample } from './stats'

type Props = {
  join: VoiceJoin
  /** The MLS topic: `voice:<channel id>` or `call:<conversation id>`. */
  topic: string
  /** A conversation call's own state for the others (ADR 0110), sent on every change and join. */
  report?: object
  /** For sound effects (ADR 0052): whether its community allows them. */
  communityId?: string
  /** Connected to the room (used to show the user in the channel for others). */
  onConnected?: () => void
  /** When the user pressed Join (performance.now()), to measure the join time. */
  joinStartedAt?: number
  onLeave: () => void
  openTopic?: OpenVoiceTopic
}

/** A LiveKit room whose media keys come only from our MLS group (ADR 0007). */
function createRoom() {
  const keyProvider = new MlsKeyProvider()
  const { speakerId } = getVoiceSettings()
  const room = new Room({
    audioOutput: speakerId ? { deviceId: speakerId } : undefined,
    // Others' audio through Web Audio, so each person's volume can go above
    // 100 % (ADR 0024); the speaker is chosen on the mix (see Microphone).
    webAudioMix: true,
    // Shared screens (ADR 0026) and cameras (ADR 0044): video reaches only
    // those who show it, at the size they show it, and nothing is sent while
    // nobody does.
    adaptiveStream: true,
    dynacast: true,
    reconnectPolicy: patient,
    // `encryption` (not the older `e2ee`) also encrypts data messages, such
    // as sound effects (ADR 0052), with the same MLS keys.
    encryption: {
      keyProvider,
      worker: new Worker(new URL('livekit-client/e2ee-worker', import.meta.url), {
        type: 'module',
      }),
    },
  })
  return { room: noteRoom(room), keyProvider, forgetKeys: () => keyProvider.forgetKeys() }
}

/**
 * The call itself: encryption, audio, the microphone. It shows nothing; what
 * the user sees (the voice panel, its bubble, who is speaking) reads what this
 * reports to voice/callState.ts (ADR 0016).
 */
export function VoiceRoom({
  join,
  topic,
  report,
  communityId,
  onConnected,
  onLeave,
  joinStartedAt,
  openTopic = openVoiceTopic,
}: Props) {
  const [{ room, keyProvider, forgetKeys }] = useState(createRoom)
  useRoomEnd(room, forgetKeys)
  const [status, setStatus] = useState<CallStatus>(() =>
    isE2EESupported() ? { state: 'securing' } : { state: 'ended', reason: 'unsupported' },
  )
  // Connect to LiveKit, and so publish the microphone, only once we hold a key.
  const [keyed, setKeyed] = useState(false)
  const sessionRef = useRef<VoiceSession>(undefined)
  const [joins, setJoins] = useState(0)
  const { deafened } = useControls()

  useEffect(() => {
    reportCall({ status })
  }, [status])
  useEffect(() => () => resetCallState(), [])
  useEffect(() => watchVoice(room, (lost) => reportCall({ lost })), [room])

  useEffect(() => {
    if (!isE2EESupported()) return
    let session: VoiceSession | undefined
    let cancelled = false
    void (async () => {
      try {
        const newGroup = await loadMls()
        await room.setE2EEEnabled(true)
        if (cancelled) return
        session = sessionRef.current = new VoiceSession({
          topic,
          identity: join.identity,
          onJoined: () => !cancelled && setJoins((n) => n + 1),
          newGroup,
          openTopic,
          onKey: (key, epoch) =>
            void keyProvider.setEpochKey(key, epoch).then(() => !cancelled && setKeyed(true)),
          onStatus: (s) => !cancelled && setStatus(s),
        })
        session.start()
      } catch {
        if (!cancelled) setStatus({ state: 'ended', reason: 'failed' })
      }
    })()
    return () => {
      cancelled = true
      session?.stop()
    }
  }, [room, keyProvider, topic, join.identity, openTopic])

  // A conversation call: tell the others our microphone, sound and screen,
  // again after every rejoin (a new connection starts with nothing).
  const reportJson = report ? JSON.stringify(report) : undefined
  useEffect(() => {
    if (reportJson && joins > 0) void sessionRef.current?.send('state', JSON.parse(reportJson))
  }, [reportJson, joins])

  // Sound effects (ADR 0052): sent and heard as encrypted data messages.
  useEffect(() => {
    if (!communityId) return
    const detach = attachSoundboard(
      {
        communityId,
        selfId: join.identity,
        send: (data) =>
          room.localParticipant.publishData(data, { reliable: true, topic: SOUND_TOPIC }),
      },
      join.sound_effects !== false,
    )
    const onData = (
      data: Uint8Array,
      participant?: { identity: string },
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic === SOUND_TOPIC) void receiveSound(data, participant?.identity)
    }
    room.on(RoomEvent.DataReceived, onData)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
      detach()
    }
  }, [room, communityId, join.identity, join.sound_effects])

  // Clips (ADR 0138): someone saving one is said to everyone in the call.
  useEffect(() => {
    const detach = attachClipNotice({
      others: () => [...room.remoteParticipants.keys()],
      send: (data, to) =>
        room.localParticipant.publishData(data, {
          reliable: true,
          topic: CLIP_TOPIC,
          ...(to ? { destinationIdentities: to } : {}),
        }),
    })
    const onData = (
      data: Uint8Array,
      participant?: { identity: string },
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== CLIP_TOPIC || !participant) return
      if (!receiveClipNotice(data, participant.identity)) return
      const name = room.remoteParticipants.get(participant.identity)?.name || ''
      toast(translate('voice.someoneSavedAClip', { name }))
      play('viewer')
    }
    room.on(RoomEvent.DataReceived, onData)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
      detach()
    }
  }, [room])

  // Watching a video together (ADR 0127): the host's play, pause and
  // position as encrypted data messages, in channel and conversation calls.
  useEffect(() => {
    const detach = attachWatch({
      selfId: join.identity,
      selfName: () => room.localParticipant.name || '',
      send: (data) =>
        room.localParticipant.publishData(data, { reliable: true, topic: WATCH_TOPIC }),
    })
    const onData = (
      data: Uint8Array,
      participant?: { identity: string },
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic === WATCH_TOPIC) receiveWatch(data, participant?.identity)
    }
    const joined = () => someoneJoined()
    const left = (p: { identity: string }) => someoneLeft(p.identity)
    room.on(RoomEvent.DataReceived, onData)
    room.on(RoomEvent.ParticipantConnected, joined)
    room.on(RoomEvent.ParticipantDisconnected, left)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
      room.off(RoomEvent.ParticipantConnected, joined)
      room.off(RoomEvent.ParticipantDisconnected, left)
      detach()
    }
  }, [room, join.identity])

  // The call's whiteboard (ADR 0133): lines as encrypted data messages. In a
  // community, its owner and moderators may also end it (ADR 0135).
  useEffect(() => {
    let moderators = new Set<string>()
    let gone = false
    const loadRoles = async () => {
      if (!communityId) return
      const members = await listMembers(communityId)
      if (gone) return
      moderators = new Set(members.filter((m) => m.role !== 'member').map((m) => m.user_id))
      rolesChanged()
    }
    void loadRoles().catch(() => {})
    const detach = attachBoard({
      selfId: join.identity,
      selfName: () => room.localParticipant.name || '',
      others: () => [...room.remoteParticipants.keys()],
      nameOf: (id) => room.remoteParticipants.get(id)?.name || '',
      isModerator: (id) => moderators.has(id),
      refreshRoles: loadRoles,
      send: (data, to) =>
        room.localParticipant.publishData(data, {
          reliable: true,
          topic: BOARD_TOPIC,
          ...(to ? { destinationIdentities: [to] } : {}),
        }),
    })
    const onData = (
      data: Uint8Array,
      participant?: { identity: string },
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic === BOARD_TOPIC) receiveBoard(data, participant?.identity)
    }
    const joined = (p: { identity: string }) => someoneJoinedBoard(p.identity)
    const left = (p: { identity: string }) => someoneLeftBoard(p.identity)
    room.on(RoomEvent.DataReceived, onData)
    room.on(RoomEvent.ParticipantConnected, joined)
    room.on(RoomEvent.ParticipantDisconnected, left)
    return () => {
      gone = true
      room.off(RoomEvent.DataReceived, onData)
      room.off(RoomEvent.ParticipantConnected, joined)
      room.off(RoomEvent.ParticipantDisconnected, left)
      detach()
    }
  }, [room, join.identity, communityId])

  // Drawing on a shared screen (ADR 0182): lines as encrypted data messages.
  useEffect(() => {
    const detach = attachInk({
      selfId: join.identity,
      nameOf: (id) => room.remoteParticipants.get(id)?.name || '',
      send: (data, to) =>
        room.localParticipant.publishData(data, {
          reliable: true,
          topic: INK_TOPIC,
          ...(to ? { destinationIdentities: [to] } : {}),
        }),
      onDrawn: (name) => {
        if (getScreenShare().watching !== join.identity)
          toast(translate('voice.someoneDrewOnIt', { name }))
      },
    })
    const onData = (
      data: Uint8Array,
      participant?: { identity: string },
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic === INK_TOPIC) receiveInk(data, participant?.identity)
    }
    const joined = (p: { identity: string }) => someoneJoinedInk(p.identity)
    const left = (p: { identity: string }) => someoneLeftInk(p.identity)
    room.on(RoomEvent.DataReceived, onData)
    room.on(RoomEvent.ParticipantConnected, joined)
    room.on(RoomEvent.ParticipantDisconnected, left)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
      room.off(RoomEvent.ParticipantConnected, joined)
      room.off(RoomEvent.ParticipantDisconnected, left)
      detach()
    }
  }, [room, join.identity])

  // Anonymous call quality, sent once when the call ends (ADR 0011).
  const [quality] = useState(() => new CallQuality())
  useEffect(() => {
    const onReconnecting = () => {
      quality.reconnected()
      play('lost')
    }
    const onReconnected = () => play('back')
    room.on(RoomEvent.Reconnecting, onReconnecting)
    room.on(RoomEvent.Reconnected, onReconnected)
    const timer = window.setInterval(() => void quality.sample(room).catch(() => undefined), 5000)
    // Development builds only: the network test tool (tools/netlab) drives the room.
    if (import.meta.env.DEV)
      (window as unknown as { __nosilenceRoom?: Room }).__nosilenceRoom = room
    return () => {
      room.off(RoomEvent.Reconnecting, onReconnecting)
      room.off(RoomEvent.Reconnected, onReconnected)
      window.clearInterval(timer)
      const report = quality.finish()
      if (report.join_ms !== undefined && report.duration_s >= 1)
        sendCallReport(report).catch(() => undefined)
    }
  }, [room, quality])

  // Quitting the desktop app: say goodbye to LiveKit so others see us leave at once.
  useEffect(() => beforeQuit(() => room.disconnect()), [room])

  // Never stay connected without encryption.
  const ended = status.state === 'ended'
  useEffect(() => {
    if (ended) void room.disconnect()
  }, [ended, room])

  return (
    <LiveKitRoom
      room={room}
      serverUrl={join.url}
      token={join.token}
      connect={keyed && !ended}
      // The microphone is published by <Microphone>, muted first in push-to-talk.
      audio={false}
      video={false}
      onConnected={() => {
        quality.joined(joinStartedAt)
        onConnected?.()
      }}
      onDisconnected={(reason) => {
        if (ended) return
        if (brokeOff(reason)) toast(translate('voice.connectionLost'), 'error')
        onLeave()
      }}
      className="voice-room"
    >
      {!ended && (
        <>
          <Microphone />
          <ConnectionReporter />
          <SpeakerReporter />
          <CallAudio deafened={deafened} />
          <StreamAudio deafened={deafened} />
          <ClipKeeper deafened={deafened} />
          <ScreenShare />
          <StageGuard>
            <StreamView />
          </StageGuard>
          <StageGuard>
            <WatchView />
          </StageGuard>
          <StageGuard>
            <BoardView />
          </StageGuard>
          <Camera />
          <StageGuard>
            <CameraStage selfId={join.identity} />
          </StageGuard>
        </>
      )}
    </LiveKitRoom>
  )
}

/** What is on the stage may fail; the talking goes on (ADR 0183). */
function StageGuard({ children }: { children: ReactNode }) {
  const { watching } = useScreenShare()
  return (
    <Guard
      resetKey={watching}
      instead={() => null}
      onFailed={() => {
        stopWatching()
        toast(translate('ui.partFailed'), 'error')
      }}
    >
      {children}
    </Guard>
  )
}

/**
 * Publishes the microphone with the chosen device. Muted by the user's mute
 * switch; in push-to-talk it opens only while the keys are held (and nothing
 * is sent before the first press). Follows device changes during the call.
 */
function Microphone() {
  const room = useRoomContext()
  const connection = useConnectionState()
  const settings = useVoiceSettings()
  const { muted } = useControls()
  const [track, setTrack] = useState<LocalAudioTrack>()
  const [guard, setGuard] = useState<MicrophoneGuard>()
  const publishing = useRef(false)
  // Counts the times a microphone came while none could be opened.
  const [tries, setTries] = useState(0)
  // The noise level the microphone runs with, and its changes, one at a time.
  const noiseApplied = useRef<NoiseLevel>(undefined)
  const noiseChanges = useRef(Promise.resolve())

  // Once connected: open the microphone and publish it (once per call).
  useEffect(() => {
    if (connection !== ConnectionState.Connected || publishing.current) return
    publishing.current = true
    let opened: LocalAudioTrack | undefined
    void (async () => {
      const { microphoneId, mode, noise } = getVoiceSettings()
      const level = usableNoise(noise)
      const mic = await createLocalAudioTrack({
        ...captureFor(level),
        deviceId: microphoneId || undefined,
      })
      opened = mic
      // Push-to-talk or muted: nothing is sent before the user means to talk.
      // Under RNNoise, nothing until the filter runs either (opened below).
      if (mode === 'push' || muted || level === 'strong') await mic.mute()
      await room.localParticipant.publishTrack(mic, { source: Track.Source.Microphone })
      noiseApplied.current = level
      await applyNoiseFilter(mic, level)
      setTrack(mic)
      reportCall({ micTrack: sentTrack(mic), micFailed: false })
    })().catch(async () => {
      reportCall({ micFailed: true })
      if (opened) {
        opened.stop()
        await room.localParticipant.unpublishTrack(opened).catch(() => {})
      }
      // Tried again when a microphone is plugged in.
      room.once(RoomEvent.MediaDevicesChanged, () => {
        publishing.current = false
        setTries((n) => n + 1)
      })
    })
    // `muted` is read once for the first publish; changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, room, tries])

  // Before the effect that opens and closes it, which needs it.
  useEffect(() => {
    if (!track) return
    const kept = guardMicrophone(room, track)
    setGuard(kept)
    return kept.stop
  }, [room, track])

  // Devices chosen during the call (the call started with the saved ones).
  const devices = useRef(getVoiceSettings())
  useEffect(() => {
    if (!track || settings.microphoneId === devices.current.microphoneId) return
    devices.current = { ...devices.current, microphoneId: settings.microphoneId }
    void room
      .switchActiveDevice('audioinput', settings.microphoneId || 'default')
      .then(() => reportCall({ micTrack: sentTrack(track) }))
      .catch(() => {})
  }, [room, track, settings.microphoneId])

  // The speaker chosen before the call: set on the Web Audio mix once it exists.
  useEffect(() => {
    if (connection !== ConnectionState.Connected || !devices.current.speakerId) return
    void room.switchActiveDevice('audiooutput', devices.current.speakerId).catch(() => {})
  }, [room, connection])

  // Noise suppression changed during the call: the microphone is opened again
  // with the browser's suppression on or off, then RNNoise is put on or taken off.
  const wantedNoise = usableNoise(settings.noise)
  useEffect(() => {
    const before = noiseApplied.current
    if (!track || before === undefined || wantedNoise === before) return
    noiseApplied.current = wantedNoise
    noiseChanges.current = noiseChanges.current
      .then(async () => {
        if (before === 'strong') await track.stopProcessor()
        await track.restartTrack({
          ...captureFor(wantedNoise),
          deviceId: getVoiceSettings().microphoneId || undefined,
        })
        await applyNoiseFilter(track, wantedNoise)
        reportCall({ micTrack: sentTrack(track) })
      })
      .catch(() => {})
  }, [track, wantedNoise])
  useEffect(() => {
    if (settings.speakerId === devices.current.speakerId) return
    devices.current = { ...devices.current, speakerId: settings.speakerId }
    void room.switchActiveDevice('audiooutput', settings.speakerId || 'default').catch(() => {})
  }, [room, settings.speakerId])

  // Muted: closed. Voice activity: open. Push-to-talk: open while the keys are held.
  const pushKeys = settings.mode === 'push' ? settings.pushKeys.join('+') : ''
  useEffect(() => {
    if (!guard) return
    reportCall({ talking: false })
    guard.open(!muted && !pushKeys)
    if (muted || !pushKeys) return
    return watchPushToTalk(pushKeys.split('+'), (down) => {
      reportCall({ talking: down })
      guard.open(down)
    })
  }, [guard, pushKeys, muted])

  return null
}

/** Strong needs audio worklets; without them the browser's suppression is used. */
const usableNoise = (noise: NoiseLevel): NoiseLevel =>
  noise === 'strong' && !canFilterNoise() ? 'standard' : noise

/**
 * Puts RNNoise on the microphone for Strong. If it cannot start, the
 * microphone is opened again with the browser's suppression, and the settings
 * say so.
 */
async function applyNoiseFilter(mic: LocalAudioTrack, level: NoiseLevel) {
  if (level !== 'strong') {
    reportCall({ noiseFailed: false })
    return
  }
  try {
    await mic.setProcessor(new NoiseFilterProcessor())
    reportCall({ noiseFailed: false })
  } catch {
    reportCall({ noiseFailed: true })
    await mic.restartTrack({
      ...captureFor('standard'),
      deviceId: getVoiceSettings().microphoneId || undefined,
    })
  }
}

/**
 * Plays everyone else's audio, each person at the volume this user chose for
 * them (ADR 0024); muted people and, while deafened, everyone are not received.
 */
function CallAudio({ deafened }: { deafened: boolean }) {
  const people = usePeopleAudio()
  const tracks = useTracks([Track.Source.Microphone, Track.Source.Unknown], {
    updateOnlyOn: [],
    onlySubscribed: true,
  }).filter((t) => !t.participant.isLocal && t.publication.kind === Track.Kind.Audio)
  return (
    <div style={{ display: 'none' }}>
      {tracks.map((t) => {
        const audio = people[t.participant.identity] ?? DEFAULT_AUDIO
        return (
          <AudioTrack
            key={`${t.participant.identity}:${t.publication.trackSid}`}
            trackRef={t}
            volume={audio.volume}
            muted={deafened || audio.muted}
          />
        )
      })}
    </div>
  )
}

/**
 * The sound of the stream being watched (ADR 0126), at the stream volume of
 * the settings. Only that stream's sound is received: someone who does not
 * watch a stream does not hear it, and its audio is not sent to them.
 */
function StreamAudio({ deafened }: { deafened: boolean }) {
  const { watching } = useScreenShare()
  const { streamVolume, streamMuted } = useVoiceSettings()
  const sounds = useTracks([Track.Source.ScreenShareAudio], { onlySubscribed: false }).filter(
    (t) => !t.participant.isLocal,
  )
  useEffect(() => {
    for (const s of sounds) {
      const pub = s.publication
      const want = s.participant.identity === watching
      if (pub instanceof RemoteTrackPublication && pub.isDesired !== want) pub.setSubscribed(want)
    }
  })
  const sound = sounds.find((s) => s.participant.identity === watching && s.publication.track)
  if (!sound) return null
  return (
    <div style={{ display: 'none' }}>
      <AudioTrack trackRef={sound} volume={streamVolume} muted={deafened || streamMuted} />
    </div>
  )
}

/**
 * Shares the screen when the voice panel asks (ADR 0026), at the quality of
 * the settings, with its sound when the picker's "share audio" is ticked
 * (ADR 0126). A stop from the browser's own bar ends
 * the share as well.
 */
function ScreenShare() {
  const room = useRoomContext()
  const { sharing } = useScreenShare()
  const { streamDrawing } = useVoiceSettings()
  useEffect(() => reportOwnShare(sharing, streamDrawing), [sharing, streamDrawing])
  useEffect(() => {
    setScreenShareHandler(async (on) => {
      if (!on) {
        await room.localParticipant.setScreenShareEnabled(false)
        return
      }
      const q = SHARE_QUALITY[getVoiceSettings().shareQuality]
      await room.localParticipant.setScreenShareEnabled(
        true,
        {
          // The shared tab's or the system's sound, as it is: no voice
          // processing, and without this app's own sound (the call), which
          // the others would hear back as an echo.
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            restrictOwnAudio: true,
          },
          systemAudio: 'include',
          resolution: q.resolution,
          contentHint: q.contentHint,
          selfBrowserSurface: 'exclude',
          surfaceSwitching: 'include',
        },
        {
          simulcast: false,
          // Music quality in stereo for the sound; DTX (silence skipping) and
          // RED (redundancy for speech) are for voices, not for films.
          audioPreset: AudioPresets.musicHighQualityStereo,
          dtx: false,
          red: false,
          screenShareEncoding: {
            maxBitrate: q.maxBitrate,
            maxFramerate: q.resolution.frameRate,
          },
        },
      )
    })
    // A new quality while sharing: the capture's size and rate, the encoder's
    // bitrate and the content hint change in place; viewers stay connected.
    setQualityHandler(async (quality) => {
      const track = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track
      if (!track) return
      const q = SHARE_QUALITY[quality]
      const media = track.mediaStreamTrack
      media.contentHint = q.contentHint
      await media.applyConstraints({
        width: { ideal: q.resolution.width },
        height: { ideal: q.resolution.height },
        frameRate: { ideal: q.resolution.frameRate },
      })
      const sender = track.sender
      if (!sender) return
      const params = sender.getParameters()
      for (const e of params.encodings ?? []) {
        e.maxBitrate = q.maxBitrate
        e.maxFramerate = q.resolution.frameRate
      }
      await sender.setParameters(params)
    })
    const published = (pub: { source: Track.Source }) => {
      if (pub.source === Track.Source.ScreenShare) reportSharing(true)
      if (pub.source === Track.Source.ScreenShareAudio) reportSharingSound(true)
    }
    const unpublished = (pub: { source: Track.Source }) => {
      if (pub.source === Track.Source.ScreenShare) reportSharing(false)
      if (pub.source === Track.Source.ScreenShareAudio) reportSharingSound(false)
    }
    room.on(RoomEvent.LocalTrackPublished, published)
    room.on(RoomEvent.LocalTrackUnpublished, unpublished)
    return () => {
      room.off(RoomEvent.LocalTrackPublished, published)
      room.off(RoomEvent.LocalTrackUnpublished, unpublished)
      endScreenShare()
    }
  }, [room])
  return null
}

/** The chosen camera at 720p, its background blurred if the user wants that. */
const openCallCamera = () => {
  const { cameraId, cameraBlur } = getVoiceSettings()
  return openCamera({
    deviceId: cameraId,
    width: 1280,
    height: 720,
    blur: cameraBlur,
    onSlow: () => toast(translate('voice.blurringIsHardWork')),
  })
}

/**
 * The camera (ADR 0044): off when the call starts, on when the voice panel
 * asks. Sent in three sizes at up to 720p; each person gets the one that fits
 * where they show it. Reports every camera video in the call for the cards.
 *
 * The app opens the camera itself and gives LiveKit the finished picture:
 * with a blurred background (ADR 0171) LiveKit never holds the camera's own,
 * so none can go out, not even while a lost connection is made again.
 */
function Camera() {
  const room = useRoomContext()
  const { cameraId, cameraBlur } = useVoiceSettings()
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false })
  const sending = useRef<{ camera: OpenedCamera; track: LocalVideoTrack; id: string }>(undefined)
  // Turning on, off and changing: one at a time.
  const changes = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    let gone = false
    const inTurn = <T,>(step: () => Promise<T>) => {
      const next = changes.current.then(step)
      changes.current = next.catch(() => undefined)
      return next
    }
    const turnOff = async () => {
      const now = sending.current
      sending.current = undefined
      if (!now) return
      now.camera.stop()
      await room.localParticipant.unpublishTrack(now.track, true)
    }
    const turnOn = async () => {
      if (sending.current) return
      const id = getVoiceSettings().cameraId
      const camera = await openCallCamera()
      if (gone) return camera.stop()
      const track = new LocalVideoTrack(camera.track, undefined, true)
      try {
        await room.localParticipant.publishTrack(track, {
          source: Track.Source.Camera,
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          videoEncoding: VideoPresets.h720.encoding,
        })
      } catch (e) {
        camera.stop()
        throw e
      }
      if (gone) return camera.stop()
      sending.current = { camera, track, id }
      watchEnd(camera)
    }
    // A camera that stopped by itself (unplugged) is off.
    const watchEnd = (camera: OpenedCamera) =>
      camera.onEnded(() => {
        if (sending.current?.camera === camera) void inTurn(turnOff).then(report, report)
      })
    const report = () => reportCamera(room.localParticipant.isCameraEnabled)

    setCameraHandler(async (on) => {
      await inTurn(on ? turnOn : turnOff)
      report()
    })
    changeCamera.current = () =>
      inTurn(async () => {
        const now = sending.current
        const { cameraId: id, cameraBlur: blur } = getVoiceSettings()
        if (!now || (now.id === id && now.camera.blur === blur)) return
        reportCameraBusy(true)
        try {
          const camera = await openCallCamera()
          if (gone) return camera.stop()
          await now.track.replaceTrack(camera.track, true)
          sending.current = { camera, track: now.track, id }
          watchEnd(camera)
          now.camera.stop()
        } catch (e) {
          // The picture stays as it was; so does what the settings say of it.
          if (blur && !now.camera.blur) updateVoiceSettings({ cameraBlur: false })
          toast(
            translate(
              e instanceof BlurError ? 'voice.theBlurCouldNotStart' : 'voice.theCameraCouldNotBe',
            ),
            'error',
          )
        } finally {
          if (!gone) reportCameraBusy(false)
        }
      })
    const changed = (pub: { source: Track.Source }) =>
      pub.source === Track.Source.Camera && report()
    room.on(RoomEvent.LocalTrackPublished, changed)
    room.on(RoomEvent.LocalTrackUnpublished, changed)
    room.on(RoomEvent.TrackMuted, changed)
    room.on(RoomEvent.TrackUnmuted, changed)
    return () => {
      gone = true
      room.off(RoomEvent.LocalTrackPublished, changed)
      room.off(RoomEvent.LocalTrackUnpublished, changed)
      room.off(RoomEvent.TrackMuted, changed)
      room.off(RoomEvent.TrackUnmuted, changed)
      sending.current?.camera.stop()
      sending.current = undefined
      endCamera()
    }
  }, [room])

  // Another camera chosen, or the background blurred or not, while it is on.
  const changeCamera = useRef<() => Promise<void>>(undefined)
  useEffect(() => {
    void changeCamera.current?.()
  }, [cameraId, cameraBlur])

  // Everyone's camera video now (muted ones left out), for the cards.
  useEffect(() => {
    const videos: Record<string, VideoTrack> = {}
    for (const t of tracks) {
      const video = t.publication?.videoTrack
      if (video && !t.publication.isMuted) videos[t.participant.identity] = video
    }
    reportCameraVideos(videos)
  }, [tracks])

  return null
}

/** Round trip of our audio and the share of incoming packets lost, every two seconds. */
function ConnectionReporter() {
  const room = useRoomContext()
  const previous = useRef(new Map<string, InboundAudioSample>())

  useEffect(() => {
    let cancelled = false
    const timer = window.setInterval(async () => {
      const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack
      const sender = mic instanceof LocalAudioTrack ? await mic.getSenderStats() : undefined
      const losses: number[] = []
      for (const p of room.remoteParticipants.values()) {
        const track = p.getTrackPublication(Track.Source.Microphone)?.audioTrack
        if (!(track instanceof RemoteAudioTrack)) continue
        const current = await track.getReceiverStats()
        if (!current) continue
        const { lossRate } = summariseInbound(current, previous.current.get(p.identity))
        previous.current.set(p.identity, current)
        if (lossRate !== undefined) losses.push(lossRate)
      }
      if (cancelled) return
      reportCall({
        rttMs: sender?.roundTripTime !== undefined ? sender.roundTripTime * 1000 : undefined,
        lossRate: losses.length ? Math.max(...losses) : undefined,
      })
    }, 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [room])

  return null
}

/** Who is speaking right now (the channel list highlights them). */
function SpeakerReporter() {
  const room = useRoomContext()
  useEffect(() => {
    const onChange = (speakers: Participant[]) =>
      reportCall({ speaking: speakers.map((p) => p.identity) })
    room.on(RoomEvent.ActiveSpeakersChanged, onChange)
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onChange)
    }
  }, [room])
  return null
}
