// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Cards about "I'm here" (ADR 0178), on every page, where a ringing call's
 * card is: someone calls the user to their room, or is here too.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import { shownName } from '../communities/channelName'
import { joinVoiceChannel } from '../home/joinVoice'
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { toast } from '../ui/toasts'
import { dropCard, useReadyCards, type ReadyCard as Card } from './ready'

export function ReadyCards() {
  return useReadyCards().map((card) => (
    <ReadyCard key={`${card.communityId} ${card.channel?.id ?? ''} ${card.from.id}`} card={card} />
  ))
}

function ReadyCard({ card }: { card: Card }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const { channel, communityId, from } = card
  const title = channel
    ? t('ready.callsYou', { name: from.display_name })
    : t('ready.hereToo', { name: from.display_name })

  async function answer() {
    if (!channel) {
      dropCard(card)
      return navigate(`/c/${communityId}`)
    }
    setBusy(true)
    try {
      await joinVoiceChannel(communityId, channel.id)
      dropCard(card)
      navigate(`/c/${communityId}/${channel.id}`)
    } catch (error) {
      toast(
        error instanceof ApiError ? error.message : t('communities.couldNotJoinTheChannel'),
        'error',
      )
      setBusy(false)
    }
  }

  return (
    <section className="ring-card ready-card" role="alertdialog" aria-label={title}>
      <Avatar id={from.id} name={from.display_name} size="large" avatar={from.avatar} />
      <div className="ring-card-text">
        <strong>{title}</strong>
        <span>
          {channel ? `${shownName(channel.name)} · ${card.communityName}` : card.communityName}
        </span>
      </div>
      <div className="ready-card-actions">
        <button type="button" disabled={busy} onClick={() => void answer()}>
          {channel ? t('home.join') : t('ready.openTheLobby')}
        </button>
        <button type="button" className="secondary" onClick={() => dropCard(card)}>
          {t('communities.notNow')}
        </button>
      </div>
    </section>
  )
}
