// SPDX-License-Identifier: AGPL-3.0-only
import type { IconName } from '../ui/Icon'

/** A channel's mark: a speaker, a hash, or a megaphone for announcements (ADR 0131). */
export function channelIcon(channel: { kind: string; announcement?: boolean }): IconName {
  if (channel.kind === 'voice') return 'speaker'
  return channel.announcement ? 'megaphone' : 'hash'
}
