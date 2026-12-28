// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeps the user's "I'm here" (ADR 0178) said while they move around the app:
 * its own hold on the community's live connection, as a call has, and an eye
 * on who else says it there.
 */
import { useContext, useEffect } from 'react'
import { sharing } from '../gateway/sharedConnections'
import { GatewayContext } from '../gateway/useCommunityLive'
import { t } from '../i18n'
import { toast } from '../ui/toasts'
import {
  announceHere,
  endMyReady,
  forgetReady,
  noteUntil,
  readyPeople,
  reconcileHere,
  useMyReady,
} from './ready'

export function ReadyKeeper({ userId }: { userId: string }) {
  const mine = useMyReady()
  useEffect(() => forgetReady, [])
  if (!mine) return null
  return (
    <Hold
      key={mine.communityId}
      communityId={mine.communityId}
      communityName={mine.communityName}
      userId={userId}
    />
  )
}

function Hold({
  communityId,
  communityName,
  userId,
}: {
  communityId: string
  communityName: string
  userId: string
}) {
  const connect = sharing(useContext(GatewayContext))
  useEffect(() => {
    let until: string | undefined
    // Whoever was here before the user is in the lobby they said it in; after
    // that, each one is told once, also when the connection comes back.
    let told: Set<string> | undefined
    const conn = connect(communityId, {
      presence: (members) => {
        const waiting = readyPeople(members, userId)
        const fresh = waiting.filter((p) => told && !told.has(p.id + p.ready_until))
        told ??= new Set()
        for (const p of waiting) told.add(p.id + p.ready_until)
        reconcileHere(communityId, waiting)
        if (fresh.length > 0) announceHere({ communityId, communityName }, fresh[fresh.length - 1])
      },
      event: () => {},
      joined: () => {},
      removed: endMyReady,
    })
    conn.sayReady?.({
      said: (at) => {
        until = at
        noteUntil(communityId, at)
      },
      refused: (reason) => {
        endMyReady()
        // Its time ran out while the connection was away: nothing went wrong.
        if (reason !== 'over') toast(t('ready.couldNotSay'), 'error')
      },
    })
    return () => {
      conn.endReady?.(until)
      conn.close()
    }
  }, [connect, communityId, communityName, userId])
  return null
}
