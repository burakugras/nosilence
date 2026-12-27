// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage, t } from '../i18n'
import type { ChannelKind } from '../api/communities'
import type { Language } from '../i18n/languages'

/**
 * The names a new community starts with (ADR 0096), as the server writes them
 * in the owner's language (`starting_names`, server gettext). Kept in step
 * with server/priv/gettext.
 */
const STARTING_NAMES: Record<Language, string>[] = [
  { en: 'Text channels', tr: 'Metin kanalları', de: 'Textkanäle', ru: 'Текстовые каналы' },
  { en: 'Voice channels', tr: 'Ses kanalları', de: 'Sprachkanäle', ru: 'Голосовые каналы' },
  { en: 'general', tr: 'genel', de: 'allgemein', ru: 'общий' },
  { en: 'General', tr: 'Genel', de: 'Allgemein', ru: 'Общий' },
]

const byName = new Map<string, Record<Language, string>>()
for (const names of STARTING_NAMES) for (const name of Object.values(names)) byName.set(name, names)

/**
 * A channel's or category's name as this person reads it: a starting name in
 * their own language, any other name as it was typed (ADR 0096).
 */
export const shownName = (name: string) => byName.get(name)?.[currentLanguage()] ?? name

/** The same list with its starting names in the reader's language. */
export const inReadersLanguage = <T extends { name: string }>(list: T[]): T[] =>
  list.map((item) => ({ ...item, name: shownName(item.name) }))

/** How a channel's messages are named: `#general`, or `Oyun Odası chat` for a voice channel's chat (ADR 0037). */
export const channelPlace = (name: string, kind?: ChannelKind | null) =>
  kind === 'voice' ? t('communities.chat', { name: shownName(name) }) : `#${shownName(name)}`
