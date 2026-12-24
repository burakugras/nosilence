// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { WebhookEmbed } from '../api/messages'

/**
 * The tag beside a webhook post's name (ADR 0123): who posted it is a
 * service, and the server could read it.
 */
export function WebhookTag() {
  const { t } = useTranslation()
  return (
    <span className="webhook-tag" title={t('webhooks.badgeHint')}>
      <span className="webhook-badge">{t('webhooks.badge')}</span>
      <span className="webhook-plain">{t('webhooks.plainLabel')}</span>
    </span>
  )
}

/** A webhook post's card: its colour on the edge, a title (a link if given), a text. */
export function WebhookCard({ embed }: { embed: WebhookEmbed }) {
  const colour =
    typeof embed.color === 'number' ? `#${embed.color.toString(16).padStart(6, '0')}` : undefined
  const title = embed.title && (
    <strong className="webhook-card-title">
      {embed.url ? (
        <a href={embed.url} target="_blank" rel="noreferrer noopener">
          {embed.title}
        </a>
      ) : (
        embed.title
      )}
    </strong>
  )
  return (
    <div className="webhook-card" style={colour ? { borderLeftColor: colour } : undefined}>
      {title}
      {embed.description && <p className="webhook-card-text">{embed.description}</p>}
    </div>
  )
}
