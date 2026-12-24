// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The call in a conversation (ADR 0110), above its messages while it goes
 * on: its people as cards, who speaks framed in green, the call's controls
 * for those in it, and "Join the call" for the others. While it rings and
 * nobody answered yet, the cards say so.
 */
import { useTranslation } from 'react-i18next'
import type { ConversationSummary } from '../api/conversations'
import { CallControls } from '../communities/VoiceRoomScene'
import { FormMessage } from '../components/Field'
import type { OnlineMember } from '../gateway/types'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toasts'
import { callPlace, conversationOf, useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { useConversationCall } from '../voice/conversationCalls'
import { useJoinConversationCall } from '../voice/useJoinConversationCall'
import { VoiceCards } from '../voice/VoiceCards'

export function ConversationCallScene({
  conversation,
  title,
  currentUserId,
}: {
  conversation: ConversationSummary
  title: string
  currentUserId: string
}) {
  const { t } = useTranslation()
  const state = useConversationCall(conversation.id)
  const call = useCall()
  const { speaking } = useCallState()
  const { joining, message, join } = useJoinConversationCall(conversation.id, title)
  const inThisCall = conversationOf(call) === conversation.id
  if (!state && !inThisCall) return null

  const people: OnlineMember[] = (state?.people ?? []).map((p) => {
    const m = conversation.members.find((x) => x.id === p.id)
    return {
      id: p.id,
      display_name: m?.display_name ?? '',
      avatar: m?.avatar ?? null,
      voice_channel_id: conversation.id,
      screen_sharing: p.screen_sharing,
      muted: p.muted,
      deafened: p.deafened,
      away: p.away,
      watching: p.watching,
      status: 'online',
      status_text: null,
    } as OnlineMember
  })
  // Rung and not answered yet, while only the caller is in it.
  const waiting = !!state && state.ringing.length > 0 && people.length <= 1
  // Everyone rung declined or missed it, and nobody else ever came.
  const alone =
    inThisCall && people.length <= 1 && !!state && state.ringing.length === 0 && !state.answered

  return (
    <section className="room-scene call-scene" aria-label={t('voice.theCall')}>
      <div className="room-scene-head">
        <span className="live-dot" aria-hidden="true" />
        <strong>{t('voice.peopleInCall', { count: people.length })}</strong>
        {waiting && <span className="call-scene-note">{t('voice.ringing')}</span>}
        {alone && <span className="call-scene-note">{t('voice.nobodyAnswered')}</span>}
        {inThisCall && <CallControls leaveLabel={t('voice.leaveCall')} />}
      </div>
      <div className="room-stage">
        {people.length > 0 && (
          <VoiceCards
            people={people}
            speaking={inThisCall ? speaking : []}
            currentUserId={currentUserId}
            room
            inCall={inThisCall}
          />
        )}
        {!inThisCall && (
          <button
            type="button"
            className="room-join"
            disabled={joining || conversation.can_write === false}
            onClick={() => void join()}
          >
            <Icon name="phone" />
            {call ? t('voice.joinCallLeaves', { name: callPlace(call) }) : t('voice.joinCall')}
          </button>
        )}
      </div>
      <FormMessage reserve={false} text={message} />
    </section>
  )
}

/** The header's call button: starts the call, or joins the one going on. */
export function CallButton({
  conversation,
  title,
}: {
  conversation: ConversationSummary
  title: string
}) {
  const { t } = useTranslation()
  const call = useCall()
  const state = useConversationCall(conversation.id)
  // From the header the reason shows as a toast: there is no room for it here.
  const { joining, join } = useJoinConversationCall(conversation.id, title, (text) =>
    toast(text, 'error'),
  )
  if (conversationOf(call) === conversation.id) return null
  const label = state ? t('voice.joinCall') : t('voice.startCall')
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      disabled={joining || conversation.can_write === false}
      onClick={() => void join()}
    >
      <Icon name="phone" />
    </button>
  )
}
