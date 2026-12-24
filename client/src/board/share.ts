// SPDX-License-Identifier: AGPL-3.0-only
import { uploadPrepared } from '../attachments/files'
import { channelApi, conversationMessages } from '../keys/sealedMessages'
import type { Call } from '../voice/call'
import { PICTURE_HEIGHT, PICTURE_WIDTH } from './draw'

/**
 * Sends the board's picture to the call's chat (ADR 0135): a voice channel's
 * own chat, or the conversation. Encrypted like any picture sent there.
 */
export async function sendToCallChat(call: Call, blob: Blob, name: string) {
  const picture = await uploadPrepared({
    blob,
    name,
    type: 'image/png',
    width: PICTURE_WIDTH,
    height: PICTURE_HEIGHT,
  })
  const [api, where] =
    call.kind === 'channel'
      ? [channelApi(call.communityId, call.channel.id), call.channel.id]
      : [conversationMessages(call.conversationId), call.conversationId]
  await api.send(where, '', { attachments: [picture] })
}
