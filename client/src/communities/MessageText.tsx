// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type ReactNode } from 'react'
import { openLink } from '../platform'
import { parseMessage, type Node } from './format'
import { splitMentions } from './mentions'

type Mentions = { names: string[]; everyone: 'everyone' | 'here' | null | undefined }

/**
 * A message's text with its formatting (ADR 0035) and mentions, drawn as
 * elements: the text is never read as HTML.
 */
export function MessageText({
  text,
  names,
  everyone,
  children,
}: Mentions & {
  text: string
  /** After the text, e.g. "(edited)". */
  children?: ReactNode
}) {
  const mentions = { names, everyone }
  const blocks = parseMessage(text)
  return (
    <div className="message-text">
      {blocks.map((b, i) => {
        const last = i === blocks.length - 1
        if (b.type === 'codeblock')
          return (
            <pre key={i} className="code-block" data-language={b.language ?? undefined}>
              <code>{b.text}</code>
            </pre>
          )
        const content = (
          <>
            {inline(b.children, mentions)}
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

function inline(nodes: Node[], mentions: Mentions): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return splitMentions(n.text, mentions.names, mentions.everyone).map((part, k) =>
          part.mention ? (
            <span key={`${i}-${k}`} className="mention">
              {part.text}
            </span>
          ) : (
            part.text
          ),
        )
      case 'code':
        return <code key={i}>{n.text}</code>
      case 'link':
        return (
          <a
            key={i}
            href={n.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(e) => {
              e.preventDefault()
              openLink(n.url)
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
  const [shown, setShown] = useState(false)
  if (shown) return <span className="spoiler shown">{children}</span>
  return (
    <span
      className="spoiler"
      role="button"
      tabIndex={0}
      aria-label="Spoiler, select to show"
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
