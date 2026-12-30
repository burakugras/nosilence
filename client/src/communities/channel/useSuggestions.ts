// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type KeyboardEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useBlocked } from '../../social/friendsStore'
import { useEmojiGroups } from '../../ui/emojiList'
import { useSkinTone } from '../../ui/skinTone'
import { useCustomEmojiView } from '../customEmojiContext'
import { emojiSuggestions, typingEmoji, type EmojiSuggestion } from '../emojiSuggest'
import { suggestions, typingMention, type Mentionable } from '../mentions'

type Suggested = Omit<EmojiSuggestion, 'glyph'> & {
  detail?: string
  glyph?: EmojiSuggestion['glyph']
}

/** What the composer offers for the @word (ADR 0017) or :word (ADR 0038) being typed. */
export function useSuggestions({
  text,
  setText,
  box,
  people,
  currentUserId,
  canMentionEveryone,
}: {
  text: string
  setText: (text: string) => void
  box: RefObject<HTMLTextAreaElement | null>
  people: Mentionable[]
  currentUserId: string
  canMentionEveryone: boolean
}) {
  // The word being typed, and the highlighted suggestion.
  const [typing, setTyping] = useState<{
    kind: 'mention' | 'emoji'
    start: number
    query: string
    index: number
  } | null>(null)
  const customEmoji = useCustomEmojiView()
  const emojiGroups = useEmojiGroups(typing?.kind === 'emoji')
  const tone = useSkinTone()
  // Everyone but the writer and the people they blocked (ADR 0019).
  const blocked = useBlocked()
  const suggested: Suggested[] = !typing
    ? []
    : typing.kind === 'mention'
      ? suggestions(
          people.filter((p) => p.id !== currentUserId && !blocked.has(p.id)),
          typing.query,
          canMentionEveryone,
        )
      : emojiGroups
        ? emojiSuggestions(typing.query, emojiGroups, customEmoji.list, tone)
        : []

  /** Follows the @word or :word before the caret. */
  function follow(value: string, caret: number) {
    const mention = typingMention(value, caret)
    const emoji = mention ? null : typingEmoji(value, caret)
    setTyping(
      mention
        ? { kind: 'mention', ...mention, index: 0 }
        : emoji && { kind: 'emoji', ...emoji, index: 0 },
    )
  }

  /** Puts "@username " or the emoji in place of the word being typed. */
  function pick(insert: string) {
    if (!typing) return
    const end = typing.start + 1 + typing.query.length
    const put = typing.kind === 'mention' ? `@${insert} ` : `${insert} `
    // Drawn at once, so the caret is in place before the next key.
    flushSync(() => {
      setText(`${text.slice(0, typing.start)}${put}${text.slice(end)}`)
      setTyping(null)
    })
    const caret = typing.start + put.length
    box.current?.setSelectionRange(caret, caret)
  }

  /** The arrows, Enter, Tab and Escape while something is offered; true if the key was used. */
  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!typing || suggested.length === 0) return false
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      setTyping({
        ...typing,
        index: (typing.index + step + suggested.length) % suggested.length,
      })
    } else if (event.key === 'Enter' || event.key === 'Tab')
      pick(suggested[typing.index]?.insert ?? suggested[0].insert)
    else if (event.key === 'Escape') setTyping(null)
    else return false
    event.preventDefault()
    return true
  }

  return {
    kind: typing?.kind,
    index: typing?.index,
    suggested,
    follow,
    pick,
    onKey,
    close: () => setTyping(null),
  }
}
