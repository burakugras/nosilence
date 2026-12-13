// SPDX-License-Identifier: AGPL-3.0-only
import { lazy, Suspense, useContext, useEffect, useRef } from 'react'
import { sharing } from '../gateway/sharedConnections'
import type { CommunityConnection } from '../gateway/types'
import { GatewayContext } from '../gateway/useCommunityLive'
import { endCall, useCall, type Call } from './call'
import { play } from '../sounds/sounds'
import { reportCallPeople, useScreenShare } from './screenShare'
import { useControls } from './callState'
import { streamSounds, type StreamPresence } from './streamSounds'

// LiveKit is large; load it only when the user joins a channel.
const VoiceRoom = lazy(() => import('./VoiceRoom').then((m) => ({ default: m.VoiceRoom })))

/**
 * The ongoing call. It belongs to the app, not to a page, so moving around
 * never drops it. It shows nothing itself: the voice panel at the bottom left
 * shows its state (ADR 0016).
 */
export function ActiveCall() {
  const call = useCall()
  if (!call) return null
  return <CallHolder key={`${call.communityId}/${call.channel.id}`} call={call} />
}

function CallHolder({ call }: { call: Call }) {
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
  const { muted, deafened } = useControls()
  useEffect(() => {
    connection.current?.setVoiceState?.({ muted, deafened })
  }, [muted, deafened])
  // Whom the user watches: the sharer sees their viewers.
  useEffect(() => {
    connection.current?.setWatching?.(watching)
  }, [watching])

  return (
    <div hidden>
      <Suspense fallback={null}>
        <VoiceRoom
          join={call.join}
          channelId={call.channel.id}
          communityId={call.communityId}
          joinStartedAt={call.startedAt}
          onConnected={() => connection.current?.setVoiceChannel(call.channel.id)}
          onLeave={endCall}
        />
      </Suspense>
    </div>
  )
}
