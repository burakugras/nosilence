// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
import type { ChannelKind } from '../api/communities'

/** How a channel's messages are named: `#general`, or `Oyun Odası chat` for a voice channel's chat (ADR 0037). */
export const channelPlace = (name: string, kind?: ChannelKind | null) =>
  kind === 'voice' ? t('communities.chat', { name }) : `#${name}`
