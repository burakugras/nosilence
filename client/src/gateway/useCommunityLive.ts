// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { accountKeys } from '../keys/accountKeys'
import { onKeysCame, refreshKeyring } from '../keys/groupKeys'
import { openMessage } from '../keys/sealedMessages'
import { connectCommunity } from './phoenixGateway'
import { keep, recall } from '../data/memoryCache'
import { sharing } from './sharedConnections'
import type { CommunityConnection, ConnectCommunity, LiveEvent, OnlineMember } from './types'

/** Tests provide a fake here instead of a real WebSocket. */
export const GatewayContext = createContext<ConnectCommunity>(connectCommunity)

type Handler = (event: LiveEvent) => void

/**
 * Messages arrive sealed (ADR 0030) and are opened before the screens see
 * them; key changes make the app load the community's keys again, which also
 * gives new members the versions they lack.
 */
const sealed = (event: LiveEvent) =>
  (event.type === 'message_created' || event.type === 'message_updated') &&
  !!(event.message as { ciphertext?: string }).ciphertext

const place = (id: string) => ({ kind: 'community' as const, id })

async function opened(communityId: string, event: LiveEvent): Promise<LiveEvent> {
  if (event.type === 'message_created' || event.type === 'message_updated')
    return { ...event, message: await openMessage(place(communityId), event.message) }
  return event
}

/** Key events reload the keys; `gotKeys` runs once keys given to this user are in. */
function noteKeys(communityId: string, event: LiveEvent, gotKeys: () => void) {
  const reload = () => void refreshKeyring(place(communityId)).catch(() => undefined)
  // Only versions given to this user change what it can open: the screens
  // load again, and messages that were locked open.
  if (event.type === 'keys_shared' && event.user_id === accountKeys()?.userId)
    void refreshKeyring(place(communityId))
      .then(gotKeys)
      .catch(() => undefined)
  if (
    event.type === 'key_changed' ||
    event.type === 'key_rotation_needed' ||
    event.type === 'keys_needed' ||
    event.type === 'member_joined'
  )
    reload()
}

export type CommunityLive = {
  online: OnlineMember[]
  /** The first presence list has arrived (until then everyone looks offline). */
  synced: boolean
  /** Increases on every (re)join; components reload what they may have missed. */
  generation: number
  /** How many times the connection opened: events before each were missed. */
  joins: number
  setVoiceChannel: (channelId: string | null) => void
  /** The user is typing in one of the community's text channels (ADR 0022). */
  typing: (channelId: string) => void
  /** Ends the user's "I'm here" (ADR 0178), wherever they said it. */
  endReady: (until: string) => void
  /** Invites those who said it to the user's voice channel. */
  callReady: () => void
  subscribe: (handler: Handler) => () => void
}

export function useCommunityLive(communityId: string, onRemoved: () => void): CommunityLive {
  // Shared with an ongoing call in the same community (see sharing()).
  const connect = sharing(useContext(GatewayContext))
  // Who was online last time shows at once, until the connection says
  // again (ADR 0080).
  const [online, setOnline] = useState<OnlineMember[]>(
    () => recall<OnlineMember[]>(`presence:${communityId}`) ?? [],
  )
  const [synced, setSynced] = useState(() => recall(`presence:${communityId}`) !== undefined)
  const [generation, setGeneration] = useState(0)
  const [joins, setJoins] = useState(0)
  const connection = useRef<CommunityConnection>(undefined)
  const handlers = useRef(new Set<Handler>())
  const removed = useRef(onRemoved)

  // Set as the page changes, not after it is drawn: a removal arriving just as
  // the community's name shows must still say which community it was (ADR 0147).
  useLayoutEffect(() => {
    removed.current = onRemoved
  }, [onRemoved])

  useEffect(() => {
    // Events keep their order: while a sealed message is being opened, the
    // ones after it wait; otherwise they go out at once.
    let queue: Promise<void> = Promise.resolve()
    let waiting = 0
    const dispatch = (e: LiveEvent) => handlers.current.forEach((h) => h(e))
    const conn = connect(communityId, {
      presence: (members) => {
        keep(`presence:${communityId}`, members)
        setOnline(members)
        setSynced(true)
      },
      event: (event) => {
        noteKeys(communityId, event, () => setGeneration((g) => g + 1))
        if (waiting === 0 && !sealed(event)) return dispatch(event)
        waiting++
        queue = queue
          .then(() => opened(communityId, event))
          .then(dispatch, () => undefined)
          .finally(() => waiting--)
      },
      joined: () => {
        setGeneration((g) => g + 1)
        setJoins((n) => n + 1)
      },
      removed: () => removed.current(),
    })
    connection.current = conn
    const stop = onKeysCame((p) => {
      if (p.kind === 'community' && p.id === communityId) setGeneration((g) => g + 1)
    })
    return () => {
      stop()
      conn.close()
      connection.current = undefined
    }
  }, [communityId, connect])

  const setVoiceChannel = useCallback((id: string | null) => {
    connection.current?.setVoiceChannel(id)
  }, [])

  const typing = useCallback((id: string) => {
    connection.current?.typing?.(id)
  }, [])

  const endReady = useCallback((until: string) => {
    connection.current?.endReady?.(until)
  }, [])

  const callReady = useCallback(() => {
    connection.current?.callReady?.()
  }, [])

  const subscribe = useCallback((handler: Handler) => {
    handlers.current.add(handler)
    return () => {
      handlers.current.delete(handler)
    }
  }, [])

  return {
    online,
    synced,
    generation,
    joins,
    setVoiceChannel,
    typing,
    endReady,
    callReady,
    subscribe,
  }
}
