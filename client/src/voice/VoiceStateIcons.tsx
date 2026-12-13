// SPDX-License-Identifier: AGPL-3.0-only
import type { OnlineMember } from '../gateway/types'
import { Icon } from '../ui/Icon'

/**
 * Someone's microphone off, or their sound too (ADR 0082), as crossed-out
 * icons next to them wherever the call's people are listed. Sound off means
 * they hear nothing and say nothing, so it shows alone.
 */
export function VoiceStateIcons({
  person,
  className = 'voice-state',
}: {
  person: Pick<OnlineMember, 'muted' | 'deafened'>
  className?: string
}) {
  if (!person.muted && !person.deafened) return null
  const label = person.deafened ? 'Sound off' : 'Microphone off'
  return (
    <span className={className} role="img" aria-label={label} title={label}>
      <Icon name={person.deafened ? 'headphonesOff' : 'micOff'} />
    </span>
  )
}
