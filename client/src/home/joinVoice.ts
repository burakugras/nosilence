// SPDX-License-Identifier: AGPL-3.0-only
import { getCommunity } from '../api/communities'
import { requestChannelJoin } from '../api/voice'
import { t } from '../i18n'
import { startCall } from '../voice/call'

/**
 * Joins a voice channel from outside its community's page (ADR 0047): the
 * call belongs to the app, so it goes on wherever the user goes next.
 */
export async function joinVoiceChannel(
  communityId: string,
  channelId: string,
  api = { getCommunity, requestChannelJoin },
) {
  const startedAt = performance.now()
  const { community, channels } = await api.getCommunity(communityId)
  const channel = channels.find((c) => c.id === channelId && c.kind === 'voice')
  if (!channel) throw new Error(t('home.voiceChannelGone'))
  const join = await api.requestChannelJoin(channel.id)
  startCall({
    kind: 'channel',
    communityId,
    communityName: community.name,
    channel,
    join,
    startedAt,
  })
}
