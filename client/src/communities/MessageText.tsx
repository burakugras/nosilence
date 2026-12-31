// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type ReactNode } from 'react'
import { openLink } from '../platform'
import { navigate } from '../router'
import { CustomEmojiImage } from '../ui/CustomEmojiImage'
import { useCustomEmojiView, type CustomEmojiView } from './customEmojiContext'
import { CodeBlock } from './CodeBlock'
import { onlyEmoji, parseMessage, type Node } from './format'
import { ownInvitePath } from './inviteLink'
import { splitMentions } from './mentions'

type Person = { username: string; display_name: string }
type Mentions = {
  /** Usernames to highlight, shown as written. */
  names?: string[]
  /** People to highlight, shown by their display name (ADR 0068). */
  mentioned?: Person[]
  everyone: 'everyone' | 'here' | null | undefined
  /** Opens a mentioned person's card (ADR 0069), given their username. */
  onMention?: (username: string, anchor: HTMLElement) => void
}
type Context = {
  names: string[]
  labels: ReadonlyMap<string, string>
  everyone: Mentions['everyone']
  onMention?: Mentions['onMention']
  emoji: CustomEmojiView
}

/**
 * A message's text with its formatting (ADR 0035) and mentions, drawn as
 * elements: the text is never read as HTML.
 */
export function MessageText({
  text,
  names = [],
  mentioned = [],
  everyone,
  onMention,
  children,
}: Mentions & {
  text: string
  /** After the text, e.g. "(edited)". */
  children?: ReactNode
}) {
  const emoji = useCustomEmojiView()
  const context: Context = {
    names: [...names, ...mentioned.map((p) => p.username)],
    labels: new Map(mentioned.map((p) => [p.username.toLowerCase(), p.display_name])),
    everyone,
    onMention,
    emoji,
  }
  const blocks = parseMessage(text)
  return (
    <div className={onlyEmoji(text.trim()) ? 'message-text only-emoji' : 'message-text'}>
      {blocks.map((b, i) => {
        const last = i === blocks.length - 1
        if (b.type === 'codeblock')
          return <CodeBlock key={i} text={b.text} language={b.language ?? undefined} />
        if (b.type === 'list') {
          const items = b.items.map((item, k) => (
            <li key={k}>
              {inline(item, context)}
              {last && k === b.items.length - 1 && children}
            </li>
          ))
          return b.start === undefined ? (
            <ul key={i}>{items}</ul>
          ) : (
            <ol key={i} start={b.start}>
              {items}
            </ol>
          )
        }
        const content = (
          <>
            {inline(b.children, context)}
            {last && children}
          </>
        )
        return b.type === 'quote' ? (
          <blockquote key={i}>{content}</blockquote>
        ) : (
          <p key={i}>{content}</p>
        )
      })}
      {(blocks.length === 0 || blocks[blocks.length - 1].type === 'codeblock') && children}
    </div>
  )
}

function inline(nodes: Node[], mentions: Context): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return splitMentions(n.text, mentions.names, mentions.everyone).map((part, k) =>
          part.mention ? (
            <Mention
              key={`${i}-${k}`}
              written={part.text}
              labels={mentions.labels}
              onOpen={mentions.onMention}
            />
          ) : (
            part.text
          ),
        )
      case 'code':
        return <code key={i}>{n.text}</code>
      case 'emoji': {
        // One deleted since, or of another community: its name.
        const found = mentions.emoji.byId.get(n.id)
        return found ? <CustomEmojiImage key={i} emoji={found} /> : `:${n.name}:`
      }
      case 'link':
        return (
          <a
            key={i}
            href={n.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(e) => {
              e.preventDefault()
              const invite = ownInvitePath(n.url)
              if (invite) navigate(invite)
              else openLink(n.url)
            }}
          >
            {n.url}
          </a>
        )
      case 'bold':
        return <strong key={i}>{inline(n.children, mentions)}</strong>
      case 'italic':
        return <em key={i}>{inline(n.children, mentions)}</em>
      case 'underline':
        return <u key={i}>{inline(n.children, mentions)}</u>
      case 'strike':
        return <s key={i}>{inline(n.children, mentions)}</s>
      case 'spoiler':
        return <Spoiler key={i}>{inline(n.children, mentions)}</Spoiler>
    }
  })
}

/** Hidden until clicked (or Enter/Space), like Discord's. */
function Spoiler({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  if (shown) return <span className="spoiler shown">{children}</span>
  return (
    <span
      className="spoiler"
      role="button"
      tabIndex={0}
      aria-label={t('communities.spoilerSelectToShow')}
      data-mark={t('communities.spoilerMark')}
      onClick={() => setShown(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setShown(true)
        }
      }}
    >
      <span aria-hidden="true">{children}</span>
    </span>
  )
}

/**
 * A highlighted mention: the person's display name, with the @username they
 * were written as shown on hover (ADR 0068).
 */
function Mention({
  written,
  labels,
  onOpen,
}: {
  written: string
  labels: ReadonlyMap<string, string>
  onOpen?: (username: string, anchor: HTMLElement) => void
}) {
  const username = written.slice(1)
  const label = labels.get(username.toLowerCase())
  // A known person opens their card (ADR 0069); @everyone and @here do not.
  if (label && onOpen)
    return (
      <button
        type="button"
        className="mention"
        title={label === username ? undefined : written}
        aria-haspopup="dialog"
        onClick={(e) => onOpen(username, e.currentTarget)}
      >
        @{label}
      </button>
    )
  if (!label || label === username) return <span className="mention">{written}</span>
  return (
    <span className="mention" title={written}>
      @{label}
    </span>
  )
}
