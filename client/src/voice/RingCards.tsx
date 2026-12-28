// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Calls ringing for the user (ADR 0110), on every page: a card for each in the
 * top right corner, under the header (ADR 0112), with the caller's picture and
 * name, Accept and Decline. Accepting joins the call and opens its
 * conversation; a ring ends by itself when nobody answers in time, or when the
 * user answers elsewhere.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { declineCall } from '../api/voice'
import { ApiError } from '../api/http'
import { navigate } from '../router'
import { useConversations } from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toasts'
import { dropRing, ringNames, useRings, type Ring } from './conversationCalls'
import { joinConversationCall } from './joinConversationCall'
import { useReadyCards } from './ready'
import { ReadyCards } from './ReadyCards'

export function RingCards() {
  const rings = useRings()
  const ready = useReadyCards()
  // Names come from the conversation list: follow it as it loads.
  useConversations()
  if (rings.length === 0 && ready.length === 0) return null
  return (
    <div className="ring-cards">
      {rings.map((ring) => (
        <RingCard key={ring.conversation_id} ring={ring} />
      ))}
      {/* "I'm here" (ADR 0178) */}
      <ReadyCards />
    </div>
  )
}

function RingCard({ ring }: { ring: Ring }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const { caller, title, conversation } = ringNames(ring)
  const callerMember = conversation?.members.find((m) => m.id === ring.caller_id)
  const name = title ?? caller

  async function accept() {
    setBusy(true)
    try {
      await joinConversationCall(ring.conversation_id, name)
      navigate(`/messages/${ring.conversation_id}`)
    } catch (error) {
      toast(error instanceof ApiError ? error.message : t('voice.couldNotStartCall'), 'error')
      setBusy(false)
    }
  }

  function decline() {
    dropRing(ring.conversation_id)
    void declineCall(ring.conversation_id).catch(() => undefined)
  }

  return (
    <section
      className="ring-card"
      role="alertdialog"
      aria-label={t('voice.callFrom', { name: caller })}
    >
      <span className="ring-avatar">
        <Avatar id={ring.caller_id} name={caller} size="large" avatar={callerMember?.avatar} />
        {title && (
          <span className="ring-group-mark" aria-hidden="true">
            <Icon name="people" />
          </span>
        )}
      </span>
      <div className="ring-card-text">
        <strong>{caller}</strong>
        <span>{title ? t('voice.callingInGroup', { group: title }) : t('voice.incomingCall')}</span>
      </div>
      <div className="ring-card-actions">
        <button
          type="button"
          className="ring-decline"
          aria-label={t('voice.decline')}
          title={t('voice.decline')}
          disabled={busy}
          onClick={decline}
        >
          <Icon name="phone" />
        </button>
        <button
          type="button"
          className="ring-accept"
          aria-label={t('voice.accept')}
          title={t('voice.accept')}
          disabled={busy}
          onClick={() => void accept()}
        >
          <Icon name="phone" />
        </button>
      </div>
    </section>
  )
}
