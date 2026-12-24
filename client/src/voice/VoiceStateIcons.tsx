// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { OnlineMember } from '../gateway/types'
import { Icon } from '../ui/Icon'

/**
 * Someone's microphone off, or their sound too (ADR 0082), as crossed-out
 * icons next to them wherever the call's people are listed; a moon when the
 * app muted them for being away (ADR 0134). Sound off means
 * they hear nothing and say nothing, so it shows alone.
 */
export function VoiceStateIcons({
  person,
  className = 'voice-state',
}: {
  person: Pick<OnlineMember, 'muted' | 'deafened' | 'away'>
  className?: string
}) {
  const { t } = useTranslation()
  if (!person.muted && !person.deafened) return null
  // Away (ADR 0134): muted by the app, after a while without them.
  const away = person.away && !person.deafened
  const label = person.deafened
    ? t('voice.soundOff')
    : away
      ? t('voice.awayMicrophoneOff')
      : t('voice.microphoneOff')
  return (
    <span
      className={away ? `${className} away` : className}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon name={person.deafened ? 'headphonesOff' : away ? 'moon' : 'micOff'} />
    </span>
  )
}
