// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useId, useState } from 'react'
import type { Reaction, Reactors } from '../../api/messages'
import { CustomEmojiImage } from '../../ui/CustomEmojiImage'
import { EmojiPicker } from '../../ui/EmojiPicker'
import { Icon } from '../../ui/Icon'
import { useCustomEmojiView } from '../customEmojiContext'
import { customReactionId } from '../customEmojiText'
import { reactorsText } from '../reactions'
import { quickReactions } from '../recentReactions'

/**
 * One reaction: clicking puts or takes back the user's; pointing at it or
 * focusing it shows who reacted (asked from the server the first time).
 */
export function ReactionButton({
  reaction: r,
  load,
  onToggle,
}: {
  reaction: Reaction
  load: () => Promise<Reactors>
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const [who, setWho] = useState<{ count: number; text: string } | null>(null)
  const [open, setOpen] = useState(false)
  const tip = useId()
  const customId = customReactionId(r.emoji)
  const custom = useCustomEmojiView().byId.get(customId ?? '')
  const name = custom ? `:${custom.name}:` : r.emoji

  const show = () => {
    setOpen(true)
    // Ask again when the count changed since.
    if (who?.count === r.count) return
    load()
      .then((reactors) => setWho({ count: r.count, text: reactorsText(reactors) }))
      .catch(() => undefined)
  }

  if (customId && !custom) return null
  return (
    <span className="reaction-wrap">
      <button
        type="button"
        className={r.me ? 'reaction mine' : 'reaction'}
        aria-pressed={r.me}
        aria-label={`${name} ${r.count}${r.me ? t('communities.includingYou') : ''}`}
        aria-describedby={open && who ? tip : undefined}
        onClick={onToggle}
        onMouseEnter={show}
        onMouseLeave={() => setOpen(false)}
        onFocus={show}
        onBlur={() => setOpen(false)}
      >
        <span aria-hidden="true">
          {custom ? <CustomEmojiImage emoji={custom} label={false} /> : r.emoji}
        </span>{' '}
        {/* Drawn anew when the count changes, so it ticks (ADR 0068). */}
        <span key={r.count} className="reaction-count">
          {r.count}
        </span>
      </button>
      {open && who && (
        <span id={tip} role="tooltip" className="reaction-tooltip">
          {t('communities.reactedWith', { text: who.text, name })}
        </span>
      )}
    </span>
  )
}

/**
 * The quick reactions, the user's recent ones first (ADR 0119; a community
 * emoji only in its community), and every emoji behind "More".
 */
export function ReactionChoices({ onPick }: { onPick: (emoji: string) => void }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const { byId } = useCustomEmojiView()
  // Read once as it opens: picking does not reorder the row under the pointer.
  const [quick] = useState(() =>
    quickReactions((e) => {
      const id = customReactionId(e)
      return !id || byId.has(id)
    }),
  )
  return (
    <div className="reaction-choices">
      <div className="quick-reactions">
        {quick.map((emoji) => {
          const custom = byId.get(customReactionId(emoji) ?? '')
          return (
            <button
              key={emoji}
              type="button"
              aria-label={t('communities.reactWith', {
                emoji: custom ? `:${custom.name}:` : emoji,
              })}
              title={custom ? `:${custom.name}:` : undefined}
              onClick={() => onPick(emoji)}
            >
              {custom ? <CustomEmojiImage emoji={custom} label={false} /> : emoji}
            </button>
          )
        })}
        <button
          type="button"
          className="icon-button"
          aria-label={t('communities.moreEmoji')}
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
        >
          <Icon name="plus" />
        </button>
      </div>
      {all && <EmojiPicker onPick={onPick} />}
    </div>
  )
}
