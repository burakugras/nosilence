// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * Joining a community's voice channel: from its row in the channel list, or
 * from the lobby (ADR 0055). One call at a time; the error is kept to show.
 */
import { useState } from 'react'
import type { Channel } from '../api/communities'
import { ApiError } from '../api/http'
import { requestChannelJoin } from '../api/voice'
import { channelOf, startCall, useCall } from '../voice/call'

export function useJoinVoice(
  community: { id: string; name: string },
  join: typeof requestChannelJoin = requestChannelJoin,
) {
  const { t } = useTranslation()
  const call = useCall()
  const [joining, setJoining] = useState<string>()
  const [message, setMessage] = useState<string>()

  /** Joins (or is already in) the channel: true; it failed: false. */
  async function joinChannel(channel: Channel): Promise<boolean> {
    if (channelOf(call)?.id === channel.id) return true
    setJoining(channel.id)
    setMessage(undefined)
    const startedAt = performance.now()
    try {
      const granted = await join(channel.id)
      startCall({
        kind: 'channel',
        communityId: community.id,
        communityName: community.name,
        channel,
        join: granted,
        startedAt,
      })
      return true
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : t('communities.couldNotJoinTheChannel'),
      )
      return false
    } finally {
      setJoining(undefined)
    }
  }

  return { call, joining, message, setMessage, joinChannel }
}
