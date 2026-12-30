// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../../i18n'
import { plainText } from '../format'

/** A message in one line: its text, or what it holds. */
export function previewOf(m: { text?: string | null; sticker?: unknown; voice?: unknown }) {
  return (
    plainText(m.text ?? '') ||
    (m.sticker
      ? t('communities.sticker')
      : m.voice
        ? t('communities.voiceMessage2')
        : t('communities.attachment'))
  ).replace(/\s+/g, ' ')
}
