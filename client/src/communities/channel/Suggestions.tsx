// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { CustomEmojiImage } from '../../ui/CustomEmojiImage'
import type { useSuggestions } from './useSuggestions'

/** The people or emoji offered over the composer for the word being typed. */
export function Suggestions({ of }: { of: ReturnType<typeof useSuggestions> }) {
  const { t } = useTranslation()
  if (!of.kind || of.suggested.length === 0) return null
  return (
    <ul
      className="mention-suggestions"
      role="listbox"
      aria-label={of.kind === 'mention' ? t('communities.mentionSomeone') : t('communities.emoji')}
    >
      {of.suggested.map((s, i) => (
        <li
          key={s.key}
          role="option"
          aria-selected={i === of.index}
          // mousedown: keep the focus in the text box.
          onMouseDown={(e) => {
            e.preventDefault()
            of.pick(s.insert)
          }}
        >
          {s.glyph !== undefined && (
            <span className="suggestion-glyph" aria-hidden="true">
              {typeof s.glyph === 'string' ? (
                s.glyph
              ) : (
                <CustomEmojiImage emoji={s.glyph} label={false} />
              )}
            </span>
          )}
          <strong>{s.label}</strong>
          {s.detail && <span className="muted">{s.detail}</span>}
        </li>
      ))}
    </ul>
  )
}
