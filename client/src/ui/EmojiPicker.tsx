// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CustomEmoji } from '../communities/customEmoji'
import { reactionOf } from '../communities/customEmojiText'
import { useCustomEmojiView } from '../communities/customEmojiContext'
import { CustomEmojiImage } from './CustomEmojiImage'
import { LoadFailed } from './LoadFailed'
import {
  emojiRank,
  loadEmoji,
  shortcode,
  withTone,
  type EmojiEntry,
  type EmojiGroup,
} from './emojiList'
import { setSkinTone, SKIN_TONES, useSkinTone } from './skinTone'

const GROUP_ICON: Record<string, string> = {
  'Smileys & Emotion': '😀',
  'People & Body': '👋',
  'Animals & Nature': '🐻',
  'Food & Drink': '🍔',
  'Travel & Places': '✈️',
  Activities: '⚽',
  Objects: '💡',
  Symbols: '❤️',
  Flags: '🏁',
}

// The data names its groups in English; these are the words for them.
const GROUP_WORD: Partial<
  Record<
    string,
    | 'smileys'
    | 'people'
    | 'animals'
    | 'food'
    | 'travel'
    | 'activities'
    | 'objects'
    | 'symbols'
    | 'flags'
  >
> = {
  'Smileys & Emotion': 'smileys',
  'People & Body': 'people',
  'Animals & Nature': 'animals',
  'Food & Drink': 'food',
  'Travel & Places': 'travel',
  Activities: 'activities',
  Objects: 'objects',
  Symbols: 'symbols',
  Flags: 'flags',
}
const groupName = (name: string) => {
  const word = GROUP_WORD[name]
  return word ? t(`ui.group_${word}`) : name
}

const MAX_RESULTS = 120
// The hand that shows the chosen skin tone (raised hand and its variants).
const TONE_HAND = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿']
const COMMUNITY = -1

type Shown = { kind: 'unicode'; entry: EmojiEntry } | { kind: 'custom'; emoji: CustomEmoji }

/**
 * Every emoji the server accepts, by group, with a search by English name
 * (ADR 0017); the community's own emoji first when there are any, and one
 * skin tone for all emoji that take one (ADR 0038). `onPick` gets the emoji,
 * or `c:id` for a community emoji.
 */
export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const { t } = useTranslation()
  const custom = useCustomEmojiView().list
  const [groups, setGroups] = useState<EmojiGroup[]>()
  const [chosen, setGroup] = useState<number>()
  const [query, setQuery] = useState('')
  const [choosingTone, setChoosingTone] = useState(false)
  // The emoji pointed at or focused, named under the grid (ADR 0119).
  const [pointed, setPointed] = useState<Shown>()
  const tone = useSkinTone()
  // The community's tab first, when it has emoji.
  const group = chosen ?? (custom.length > 0 ? COMMUNITY : 0)

  const [unheard, setUnheard] = useState(false)
  const load = useCallback(() => {
    loadEmoji().then(setGroups, () => setUnheard(true))
  }, [])
  useEffect(load, [load])

  const shown = useMemo<Shown[]>(() => {
    if (!groups) return []
    const q = query.trim().toLowerCase()
    const unicode = (entries: EmojiEntry[]) =>
      entries.map((entry): Shown => ({ kind: 'unicode', entry }))
    const own = (list: CustomEmoji[]) => list.map((emoji): Shown => ({ kind: 'custom', emoji }))
    if (!q) return group === COMMUNITY ? own(custom) : unicode(groups[group]?.emoji ?? [])
    // By how well the name answers (ADR 0119): the community's first.
    const ranked = <T,>(list: T[], name: (x: T) => string) =>
      list
        .map((x) => ({ x, rank: emojiRank(name(x), q) }))
        .filter((r) => r.rank >= 0)
        .sort((a, b) => a.rank - b.rank)
        .map((r) => r.x)
    return [
      ...own(ranked(custom, (e) => e.name)),
      ...unicode(
        ranked(
          groups.flatMap((g) => g.emoji),
          ([, name]) => name,
        ),
      ),
    ].slice(0, MAX_RESULTS)
  }, [groups, group, query, custom])

  const label = query
    ? t('ui.results')
    : group === COMMUNITY
      ? t('ui.community')
      : groups?.[group] && groupName(groups[group].name)

  return (
    <div className="emoji-picker">
      <div className="emoji-search">
        <input
          type="search"
          aria-label={t('ui.searchEmoji')}
          placeholder={t('ui.searchEmoji')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="icon-button tone-button"
          aria-label={t('ui.skinTone', { value: t(`ui.tone_${SKIN_TONES[tone]}`) })}
          aria-expanded={choosingTone}
          title={t('ui.skinTone2')}
          onClick={() => setChoosingTone((c) => !c)}
        >
          {TONE_HAND[tone]}
        </button>
      </div>
      {choosingTone && (
        <div className="tone-choices" role="radiogroup" aria-label={t('ui.skinTone2')}>
          {TONE_HAND.map((hand, i) => (
            <button
              key={hand}
              type="button"
              role="radio"
              aria-checked={i === tone}
              aria-label={t(`ui.tone_${SKIN_TONES[i]}`)}
              title={t(`ui.tone_${SKIN_TONES[i]}`)}
              onClick={() => {
                setSkinTone(i)
                setChoosingTone(false)
              }}
            >
              {hand}
            </button>
          ))}
        </div>
      )}
      {!query && groups && (
        <div className="emoji-groups" role="tablist" aria-label={t('ui.emojiGroups')}>
          {custom.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={group === COMMUNITY}
              aria-label={t('ui.community')}
              title={t('ui.community')}
              onClick={() => setGroup(COMMUNITY)}
            >
              <CustomEmojiImage emoji={custom[0]} label={false} />
            </button>
          )}
          {groups.map((g, i) => (
            <button
              key={g.name}
              type="button"
              role="tab"
              aria-selected={i === group}
              aria-label={groupName(g.name)}
              title={groupName(g.name)}
              onClick={() => setGroup(i)}
            >
              {GROUP_ICON[g.name] ?? g.emoji[0]?.[0]}
            </button>
          ))}
        </div>
      )}
      {/* Loading and "none found" sit over the whole width, not in one of
          the grid's narrow cells (ADR 0119). */}
      {!groups && unheard ? (
        <LoadFailed className="small" again={load} />
      ) : !groups ? (
        <p className="emoji-none muted" role="status">
          {t('ui.loading')}
        </p>
      ) : shown.length === 0 ? (
        <p className="emoji-none muted" role="status">
          {t('ui.noEmojiFound')}
        </p>
      ) : (
        <div className="emoji-grid" aria-label={label}>
          {shown.map((s) =>
            s.kind === 'custom' ? (
              <button
                key={s.emoji.id}
                type="button"
                aria-label={`:${s.emoji.name}:`}
                onClick={() => onPick(reactionOf(s.emoji))}
                {...point(s)}
              >
                <CustomEmojiImage emoji={s.emoji} label={false} />
              </button>
            ) : (
              <button
                key={s.entry[0]}
                type="button"
                aria-label={s.entry[1]}
                onClick={() => onPick(withTone(s.entry, tone))}
                {...point(s)}
              >
                {withTone(s.entry, tone)}
              </button>
            ),
          )}
        </div>
      )}
      {/* Only one still shown: a search can take away the one pointed at. */}
      <EmojiPreview shown={pointed && shown.includes(pointed) ? pointed : shown[0]} tone={tone} />
    </div>
  )

  function point(s: Shown) {
    const off = () => setPointed((p) => (p === s ? undefined : p))
    return {
      onMouseEnter: () => setPointed(s),
      onMouseLeave: off,
      onFocus: () => setPointed(s),
      onBlur: off,
    }
  }
}

/**
 * The emoji pointed at, large, with what one types for it: how a community's
 * own emoji are learnt (ADR 0119). Seen only: each button is named already.
 */
function EmojiPreview({ shown, tone }: { shown?: Shown; tone: number }) {
  return (
    <div className="emoji-preview" aria-hidden="true">
      {shown && (
        <>
          <span className="emoji-preview-glyph">
            {shown.kind === 'custom' ? (
              <CustomEmojiImage emoji={shown.emoji} label={false} />
            ) : (
              withTone(shown.entry, tone)
            )}
          </span>
          <span className="emoji-preview-name">
            :{shown.kind === 'custom' ? shown.emoji.name : shortcode(shown.entry[1])}:
          </span>
        </>
      )}
    </div>
  )
}
