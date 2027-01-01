// SPDX-License-Identifier: AGPL-3.0-only
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { sharing } from '../gateway/sharedConnections'
import type { CommunityConnection } from '../gateway/types'
import { GatewayContext } from '../gateway/useCommunityLive'
import { endCall, useCall, type ChannelCall, type ConversationCall } from './call'
import { useConversationCall } from './conversationCalls'
import { conversationsNow } from '../social/conversationsStore'
import type { OnlineMember } from '../gateway/types'
import { play } from '../sounds/sounds'
import { reportCallPeople, useScreenShare } from './screenShare'
import { useCallState, useControls } from './callState'
import { watchAway } from './away'
import { streamSounds, type StreamPresence } from './streamSounds'
import { noteCalled, takeCallOver } from './ready'
import { Guard } from '../ui/Guard'
import { toast } from '../ui/toasts'
import { t } from '../i18n'
import { loadCode } from '../loadCode'

// LiveKit is large; load it only when the user joins a channel. React keeps a
// failed load for good, so the next call gets a new one.
const newRoom = () =>
  lazy(() => loadCode(() => import('./VoiceRoom').then((m) => ({ default: m.VoiceRoom }))))
let room = newRoom()

function VoiceRoom(props: ComponentProps<typeof room>) {
  const [Room] = useState(() => room)
  return <Room {...props} />
}

/** A call that breaks ends, and says so; the app stays (ADR 0183). */
function CallGuard({ children }: { children: ReactNode }) {
  return (
    <Guard
      instead={() => null}
      onFailed={() => {
        room = newRoom()
        endCall()
        toast(t('ui.callFailed'), 'error')
      }}
    >
      {children}
    </Guard>
  )
}

/**
 * The ongoing call. It belongs to the app, not to a page, so moving around
 * never drops it. It shows nothing itself: the voice panel at the bottom left
 * shows its state (ADR 0016).
 */
export function ActiveCall() {
  const call = useCall()
  if (!call) return null
  if (call.kind === 'conversation')
    return (
      <CallGuard key={`call/${call.conversationId}`}>
        <ConversationCallHolder call={call} />
      </CallGuard>
    )
  return (
    <CallGuard key={`${call.communityId}/${call.channel.id}`}>
      <CallHolder call={call} />
    </CallGuard>
  )
}

function CallHolder({ call }: { call: ChannelCall }) {
  const connect = sharing(useContext(GatewayContext))
  const connection = useRef<CommunityConnection>(undefined)

  // The call's own hold on the community's live connection: others see the
  // user in the voice channel even when the community is not on screen.
  useEffect(() => {
    // The people in the channel: shown with the stream; their changes sound.
    let before: StreamPresence[] | undefined
    const conn = connect(call.communityId, {
      presence: (members) => {
        const here = members.filter((m) => m.voice_channel_id === call.channel.id)
        reportCallPeople(here)
        const now = here.map((m) => ({
          id: m.id,
          sharing: !!m.screen_sharing,
          watching: m.watching ?? null,
        }))
        // The first list is how things were; only changes after it sound.
        if (before) streamSounds(before, now, call.join.identity).forEach(play)
        before = now
      },
      event: () => {},
      joined: () => {},
      // Removed from the community, or it was deleted.
      removed: endCall,
    })
    connection.current = conn
    return () => {
      connection.current = undefined
      reportCallPeople([])
      conn.close()
    }
  }, [connect, call.communityId, call.channel.id, call.join.identity])

  // Sharing shows as "LIVE" next to the user for the whole community.
  const { sharing: screenShared, watching } = useScreenShare()
  useEffect(() => {
    connection.current?.setScreenSharing?.(screenShared)
  }, [screenShared])
  // Microphone and sound off show next to the user for the community (ADR 0082).
  const { muted, deafened, away } = useControls()
  useEffect(() => {
    connection.current?.setVoiceState?.({ muted, deafened, away })
  }, [muted, deafened, away])
  // Away after a while without a sign of the user (ADR 0134).
  useEffect(() => watchAway(call.join.identity), [call.join.identity])
  // Whom the user watches: the sharer sees their viewers.
  useEffect(() => {
    connection.current?.setWatching?.(watching)
  }, [watching])

  return (
    <div hidden>
      <Suspense fallback={null}>
        <VoiceRoom
          join={call.join}
          topic={`voice:${call.channel.id}`}
          communityId={call.communityId}
          joinStartedAt={call.startedAt}
          onConnected={() => {
            connection.current?.setVoiceChannel(call.channel.id)
            // "Go together" (ADR 0178): those who wait are called to this room.
            if (!takeCallOver(call.channel.id)) return
            connection.current?.callReady?.()
            noteCalled(call.communityId)
          }}
          onLeave={endCall}
        />
      </Suspense>
    </div>
  )
}

/**
 * A conversation's call (ADR 0110): who is in it comes from the user's own
 * topic, and the call's topic tells the others this device's state.
 */
function ConversationCallHolder({ call }: { call: ConversationCall }) {
  const state = useConversationCall(call.conversationId)
  const { sharing, watching } = useScreenShare()
  const { muted, deafened, away } = useControls()
  useEffect(() => watchAway(call.join.identity), [call.join.identity])

  // Out of the group, or a block between the two (ADR 0212): the call is left
  // at once, as a channel's is, whichever of the two servers says it first.
  const { status } = useCallState()
  const removed = status?.state === 'ended' && status.reason === 'removed'
  useEffect(() => {
    if (removed) endCall()
  }, [removed])

  // The people in the call, shaped as a channel's, for the stream and its sounds.
  const before = useRef<StreamPresence[]>(undefined)
  useEffect(() => {
    const people = state?.people ?? []
    const members = conversationsNow()?.find((c) => c.id === call.conversationId)?.members ?? []
    const here: OnlineMember[] = people.map((p) => {
      const m = members.find((x) => x.id === p.id)
      return {
        id: p.id,
        display_name: m?.display_name ?? '',
        avatar: m?.avatar ?? null,
        voice_channel_id: call.conversationId,
        screen_sharing: p.screen_sharing,
        muted: p.muted,
        deafened: p.deafened,
        away: p.away,
        watching: p.watching,
        status: 'online',
        status_text: null,
      } as OnlineMember
    })
    reportCallPeople(here)
    const now = people.map((p) => ({ id: p.id, sharing: p.screen_sharing, watching: p.watching }))
    if (before.current) streamSounds(before.current, now, call.join.identity).forEach(play)
    before.current = now
  }, [state, call.conversationId, call.join.identity])
  useEffect(() => () => reportCallPeople([]), [])

  return (
    <div hidden>
      <Suspense fallback={null}>
        <VoiceRoom
          join={call.join}
          topic={`call:${call.conversationId}`}
          report={{ muted, deafened, away, screen_sharing: sharing, watching }}
          joinStartedAt={call.startedAt}
          onLeave={endCall}
        />
      </Suspense>
    </div>
  )
}
