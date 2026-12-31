// SPDX-License-Identifier: AGPL-3.0-only
import { withNames } from './names'
/**
 * Message formatting (ADR 0035): a small Discord-like set, parsed into a tree
 * that is drawn as elements, never as HTML.
 *
 * Blocks: ```code blocks```, "> " quotes and lists: two or more lines in a
 * row that start with "- ", or are numbered in order (ADR 0197). Inline: `code`, ||spoiler||,
 * **bold**, __underline__, *italic* or _italic_, ~~strike~~, and web
 * addresses as links. A backslash shows the next mark as it is (\*).
 * Links are only the addresses themselves: no hidden "[text](address)", so
 * what one sees is where one goes. A community's own emoji is <:name:id>
 * (ADR 0038).
 */

export type Node =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; url: string }
  | { type: 'emoji'; name: string; id: string }
  | { type: 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler'; children: Node[] }

export type Block =
  | { type: 'paragraph'; children: Node[] }
  | { type: 'quote'; children: Node[] }
  /** `start`: the first number of a numbered list. */
  | { type: 'list'; start?: number; items: Node[][] }
  | { type: 'codeblock'; language: string | null; text: string }

type Rule = {
  pattern: RegExp
  /** `depth`: how many marks it is inside of. */
  node: (m: RegExpExecArray, depth: number) => Node
}

/** Marks inside marks are read this deep; further in they stay as written (ADR 0191). */
const MAX_DEPTH = 10

const inner =
  (type: 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler') =>
  (m: RegExpExecArray, depth: number) =>
    ({ type, children: parseInline(m[1], depth + 1) }) as Node

/** Address characters that end a sentence rather than the address. */
const TRAILING = '.,:;!?\'"'

// Tried at every position; the earliest match wins, then the first rule.
const RULES: Rule[] = [
  { pattern: /\\([*_~`|\\>])/y, node: (m) => ({ type: 'text', text: m[1] }) },
  { pattern: /`([^`\n]+)`/y, node: (m) => ({ type: 'code', text: m[1] }) },
  { pattern: /\|\|([\s\S]+?)\|\|/y, node: inner('spoiler') },
  { pattern: /\*\*([\s\S]+?)\*\*(?!\*)/y, node: inner('bold') },
  { pattern: /__([\s\S]+?)__(?!_)/y, node: inner('underline') },
  { pattern: /~~([\s\S]+?)~~/y, node: inner('strike') },
  { pattern: /\*(?![\s*])([\s\S]*?[^\s*])\*(?!\*)/y, node: inner('italic') },
  // _italic_ only between words' edges, so snake_case_names stay as they are.
  {
    pattern: /(?<![\p{L}\p{N}_])_(?![\s_])([\s\S]*?[^\s_])_(?![\p{L}\p{N}_])/uy,
    node: inner('italic'),
  },
  { pattern: /https?:\/\/[^\s<>]+/y, node: (m) => ({ type: 'link', url: m[0] }) },
  {
    pattern: /<:([a-z0-9_]{2,32}):([0-9a-f-]{36})>/y,
    node: (m) => ({ type: 'emoji', name: m[1], id: m[2] }),
  },
]

// Where a rule could start: a cheap check before trying the rules.
const STARTS = /[\\`|*_~h<]/g

/** Inline formatting of one paragraph or quote. */
export function parseInline(text: string, depth = 0): Node[] {
  if (depth >= MAX_DEPTH) return text ? [{ type: 'text', text }] : []
  const out: Node[] = []
  let plain = ''
  let i = 0
  const flush = () => {
    if (plain) out.push({ type: 'text', text: plain })
    plain = ''
  }
  while (i < text.length) {
    STARTS.lastIndex = i
    const next = STARTS.exec(text)
    if (!next) break
    plain += text.slice(i, next.index)
    i = next.index
    let matched = false
    for (const rule of RULES) {
      rule.pattern.lastIndex = i
      const m = rule.pattern.exec(text)
      if (!m) continue
      let length = m[0].length
      let node = rule.node(m, depth)
      if (node.type === 'link') {
        const url = trimLink(node.url)
        length = url.length
        node = { type: 'link', url }
      }
      // An escaped mark joins the text around it.
      if (node.type === 'text') plain += node.text
      else {
        flush()
        out.push(node)
      }
      i += length
      matched = true
      break
    }
    if (!matched) {
      plain += text[i]
      i += 1
    }
  }
  plain += text.slice(i)
  flush()
  return out
}

/** An address without the punctuation after it; a closing bracket only if it opened. */
function trimLink(url: string) {
  let open = 0
  for (const c of url) open += c === '(' ? 1 : c === ')' ? -1 : 0
  let end = url.length
  while (end > 0)
    if (TRAILING.includes(url[end - 1])) end--
    else if (url[end - 1] === ')' && open < 0) {
      open++
      end--
    } else break
  return url.slice(0, end)
}

// ```js + a new line names the language; the rest, up to the closing ```, is code.
const FENCE = /```(?:([\w+-]{1,20})\n)?\n?([\s\S]*?)```/g

/** The whole message: code blocks first (nothing inside is formatted), then quotes. */
export function parseMessage(text: string): Block[] {
  const blocks: Block[] = []
  let last = 0
  for (const m of text.matchAll(FENCE)) {
    const start = m.index ?? 0
    blocks.push(...textBlocks(text.slice(last, start)))
    blocks.push({
      type: 'codeblock',
      language: m[1] ? m[1].toLowerCase() : null,
      text: m[2].replace(/\n$/, ''),
    })
    last = start + m[0].length
  }
  blocks.push(...textBlocks(text.slice(last)))
  return blocks
}

const BULLET = /^- +(?=\S)/
const NUMBER = /^(\d{1,3})\. +(?=\S)/

/**
 * The list that starts at `lines[from]`, or nothing: one line alone stays as
 * it was written ("- ok"), and so do numbers that are not in order, as a list
 * would show others.
 */
function listAt(lines: string[], from: number) {
  const first = NUMBER.exec(lines[from])
  const start = first ? Number(first[1]) : undefined
  const items: Node[][] = []
  for (let i = from; i < lines.length; i++) {
    const mark = (start === undefined ? BULLET : NUMBER).exec(lines[i])
    if (!mark || (start !== undefined && Number(mark[1]) !== start + items.length)) break
    items.push(parseInline(lines[i].slice(mark[0].length)))
  }
  return items.length > 1 ? { type: 'list' as const, start, items } : undefined
}

/** Lines starting with "> " make quotes, those of a list a list; the rest are paragraphs. */
function textBlocks(text: string): Block[] {
  const trimmed = text.replace(/^\n/, '').replace(/\n$/, '')
  if (!trimmed) return []
  const blocks: Block[] = []
  let quote: string[] = []
  let para: string[] = []
  const flush = () => {
    if (quote.length) blocks.push({ type: 'quote', children: parseInline(quote.join('\n')) })
    if (para.length) blocks.push({ type: 'paragraph', children: parseInline(para.join('\n')) })
    quote = []
    para = []
  }
  const lines = trimmed.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const list = listAt(lines, i)
    if (list) {
      flush()
      blocks.push(list)
      i += list.items.length - 1
      continue
    }
    const q = /^> ?(.*)$/.exec(line)
    if (q && line.startsWith('>')) {
      if (para.length) flush()
      quote.push(q[1])
    } else {
      if (quote.length) flush()
      para.push(line)
    }
  }
  flush()
  return blocks
}

/**
 * The text without its marks, for one-line previews (a reply's quote, pins,
 * search results, notifications). A spoiler stays hidden; a mention shows the
 * person's name where the app knows it (ADR 0076).
 */
export function plainText(text: string): string {
  const inline = (nodes: Node[]): string =>
    nodes
      .map((n) =>
        n.type === 'text'
          ? withNames(n.text)
          : n.type === 'code'
            ? n.text
            : n.type === 'link'
              ? n.url
              : n.type === 'emoji'
                ? `:${n.name}:`
                : n.type === 'spoiler'
                  ? '(spoiler)'
                  : inline(n.children),
      )
      .join('')
  return parseMessage(text)
    .map((b) =>
      b.type === 'codeblock'
        ? b.text
        : b.type === 'list'
          ? b.items
              .map((item, i) => (b.start === undefined ? '- ' : `${b.start + i}. `) + inline(item))
              .join('\n')
          : inline(b.children),
    )
    .join('\n')
}

// Only emoji (at most 10) and spaces: such a message is drawn large (ADR 0038).
const ONLY_EMOJI =
  /^(?:\s|\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|<:[a-z0-9_]{2,32}:[0-9a-f-]{36}>)+$/u
const EMOJI_COUNT = /\p{Extended_Pictographic}|<:[a-z0-9_]{2,32}:[0-9a-f-]{36}>/gu
export const onlyEmoji = (text: string) =>
  ONLY_EMOJI.test(text) && (text.match(EMOJI_COUNT)?.length ?? 0) <= 10

/** Wraps the selection in a mark (Ctrl+B, Ctrl+I, Ctrl+U): the new text and selection. */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  mark: string,
): { value: string; start: number; end: number } {
  const selected = value.slice(start, end)
  // Already wrapped: unwrap.
  if (
    value.slice(start - mark.length, start) === mark &&
    value.slice(end, end + mark.length) === mark
  )
    return {
      value: value.slice(0, start - mark.length) + selected + value.slice(end + mark.length),
      start: start - mark.length,
      end: end - mark.length,
    }
  return {
    value: value.slice(0, start) + mark + selected + mark + value.slice(end),
    start: start + mark.length,
    end: end + mark.length,
  }
}

const SHORTCUTS: Record<string, string> = { b: '**', i: '*', u: '__' }

/**
 * Ctrl+B, Ctrl+I and Ctrl+U in a message box: wraps the selection and keeps
 * it selected. False for any other key.
 */
export function formatShortcut(
  event: {
    key: string
    ctrlKey: boolean
    metaKey: boolean
    altKey: boolean
    shiftKey: boolean
    preventDefault: () => void
    currentTarget: HTMLTextAreaElement
  },
  set: (value: string, caret: number) => void,
): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
  const mark = SHORTCUTS[event.key.toLowerCase()]
  if (!mark) return false
  event.preventDefault()
  const el = event.currentTarget
  const next = wrapSelection(el.value, el.selectionStart, el.selectionEnd, mark)
  set(next.value, next.end)
  // After the new value is drawn.
  requestAnimationFrame(() => el.setSelectionRange(next.start, next.end))
  return true
}
