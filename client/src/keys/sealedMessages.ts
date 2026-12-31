// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * End-to-end encrypted messages, in community channels (ADR 0030) and in
 * conversations (ADR 0031). The app seals the text and the files'
 * descriptions (with their keys) with the place's key; the server stores and
 * relays the ciphertext with the key version, plus a blind index for search:
 * keyed fingerprints of word starts.
 *
 * Messages are opened here, at the edge, so the screens keep working with
 * plain `Message`s. A message whose key has not reached the user yet shows
 * as locked.
 */
import { isVoice, type AttachmentMeta } from '../attachments/files'
import type { LinkPreview } from '../links/preview'
import {
  conversationApi,
  conversationMessageHistory,
  editConversationSealed,
  sendConversationSealed,
} from '../api/conversations'
import type { Place } from '../api/groupKeys'
import { ApiError } from '../api/http'
import {
  deleteMessage,
  editSealed,
  isGroupDraft,
  listMessages,
  listThreadMessages,
  markThreadRead,
  listPins,
  listWithFiles,
  endPoll,
  listPollVoters,
  listReactors,
  markRead,
  messageHistory,
  pinMessage,
  reactToMessage,
  sendSealed,
  votePoll,
  type Forwarded,
  type Mentions,
  type Message,
  type MessageVersion,
  type ReplyPreview,
  type SealedBody,
} from '../api/messages'
import type { MessageApi } from '../communities/channel/messageApi'
import { fold } from '../search/terms'
import { fromBase64, toBase64 } from './base64'
import { accountKeys } from './accountKeys'
import { keyring, refreshKeyring, sendingKey, versionKey } from './groupKeys'
import { readInside, type Inside } from './inside'

export type { Place }

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** A message as the server sends it: sealed, or plain in tests' fakes. */
export type Sealed = { ciphertext?: string; key_version?: number; text?: string }

/**
 * Bound into every message: its channel or conversation (`where`), so it
 * cannot be moved to another.
 */
const messageContext = (where: string) => encoder.encode(`nosilence message v1|${where}`)

const NONCE = 12
/** Word starts indexed per word, and fingerprints per message (the server allows 600). */
const MAX_PREFIX = 12
const MAX_TOKENS = 600

/** The words of a text as the search index holds them: folded, unique. */
const words = (text: string) => [
  ...new Set(
    fold(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  ),
]

async function fingerprint(key: CryptoKey, piece: string) {
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(piece)))
  // 8 bytes, URL-safe Base64 without padding: 11 characters.
  return toBase64(mac.slice(0, 8)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 11)
}

/**
 * The blind index of a text: a fingerprint of every start of every word, up
 * to 12 letters. Over the limit the shortest starts go first.
 */
async function indexTokens(key: CryptoKey, text: string) {
  const starts = new Set<string>()
  for (const w of words(text))
    for (let n = 1; n <= Math.min(w.length, MAX_PREFIX); n++)
      starts.add([...w].slice(0, n).join(''))
  const kept = [...starts].sort((a, b) => b.length - a.length).slice(0, MAX_TOKENS)
  return Promise.all(kept.map((s) => fingerprint(key, s)))
}

/** Seals a message for `where` (a channel or conversation) with the place's sending key. */
export async function sealMessage(
  place: Place,
  where: string,
  text: string,
  attachments: AttachmentMeta[] = [],
  pollOptions?: string[],
  link?: LinkPreview,
  forwarded?: Forwarded,
  sticker?: string,
) {
  const { version, key } = await sendingKey(place)
  const author = accountKeys()?.userId
  const inside: Inside = {
    v: 1,
    t: text,
    ...(author ? { u: author } : {}),
    ...(attachments.length > 0 ? { a: attachments.map(({ url: _url, ...meta }) => meta) } : {}),
    ...(pollOptions ? { p: pollOptions } : {}),
    ...(link ? { l: sealedLink(link) } : {}),
    ...(forwarded ? { f: sealedForward(forwarded) } : {}),
    ...(sticker ? { s: sticker } : {}),
  }
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE))
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: messageContext(where) },
      key.message,
      encoder.encode(JSON.stringify(inside)),
    ),
  )
  const ciphertext = new Uint8Array(NONCE + sealed.length)
  ciphertext.set(nonce)
  ciphertext.set(sealed, NONCE)
  return {
    ciphertext: toBase64(ciphertext),
    key_version: version,
    // The options are searchable with the question.
    search_tokens: await indexTokens(key.search, [text, ...(pollOptions ?? [])].join(' ')),
  }
}

const sealedLink = ({ url, title, description, site, image }: LinkPreview): Inside['l'] => {
  const { url: _url, ...picture } = image ?? ({} as AttachmentMeta)
  return {
    u: url,
    t: title,
    ...(description ? { d: description } : {}),
    ...(site ? { s: site } : {}),
    ...(image ? { i: picture } : {}),
  }
}

const sealedForward = ({ from, at, href, community, conversation }: Forwarded) => ({
  n: from,
  at,
  ...(href ? { h: href } : {}),
  ...(community ? { c: community } : {}),
  ...(conversation ? { k: conversation } : {}),
})

/** A sealed origin as the screens show it. */
const openedForward = (f: NonNullable<Inside['f']>): Forwarded => ({
  from: f.n,
  at: f.at,
  ...(f.h ? { href: f.h } : {}),
  ...(f.c ? { community: f.c } : {}),
  ...(f.k ? { conversation: f.k } : {}),
})

/** A sealed card as the screens show it, its picture with its link. */
const openedLink = (
  l: NonNullable<Inside['l']>,
  links: Map<string, string | undefined>,
): LinkPreview => ({
  url: l.u,
  title: l.t,
  ...(l.d ? { description: l.d } : {}),
  ...(l.s ? { site: l.s } : {}),
  ...(l.i ? { image: { ...l.i, url: links.get(l.i.id) } } : {}),
})

/** Opens a sealed content; null when this device lacks its key, or it was changed. */
async function openInside(place: Place, where: string, sealed: Sealed) {
  if (!sealed.ciphertext || sealed.key_version === undefined) return null
  const key = await versionKey(place, sealed.key_version).catch(() => undefined)
  if (!key) return null
  try {
    const bytes = fromBase64(sealed.ciphertext)
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, NONCE), additionalData: messageContext(where) },
      key.message,
      bytes.slice(NONCE),
    )
    // Whoever sealed it may have put anything in it (ADR 0191).
    return readInside(JSON.parse(decoder.decode(plain)))
  } catch {
    return null
  }
}

/** A sealed description's text and files (a community emoji, ADR 0038), or null. */
export async function openSealed(place: Place, where: string, sealed: Sealed) {
  const inside = await openInside(place, where, sealed)
  return inside && { text: inside.t, files: inside.a ?? [] }
}

/** The text of a sealed content, or null if it cannot be opened yet. */
export async function openText(place: Place, where: string, sealed: Sealed) {
  if (sealed.text !== undefined && !sealed.ciphertext) return sealed.text
  return (await openInside(place, where, sealed))?.t ?? null
}

type Author = { id: string } | null | undefined

/**
 * The server says who wrote a message; the message itself says it too, sealed
 * (ADR 0202). Another name on it is not shown as that person's words. Nothing
 * to compare in older messages, and once the author's account is gone.
 */
const notTheirs = (inside: Inside | null, author: Author) =>
  !!inside?.u && !!author && inside.u !== author.id

/** Words that came unsealed under a person's name: people's apps always seal. */
const neverSealed = (wire: Sealed, author: Author) => !wire.ciphertext && !!wire.text && !!author

/** A notification's words: the text, or what a sticker message (ADR 0065) is. */
export async function openNoticeText(
  place: Place,
  where: string,
  sealed: Sealed,
  author?: { id: string } | null,
) {
  if (neverSealed(sealed, author)) return null
  if (sealed.text !== undefined && !sealed.ciphertext) return sealed.text
  const inside = await openInside(place, where, sealed)
  if (!inside || notTheirs(inside, author)) return null
  return inside.t || (inside.s ? t('keys.sentASticker') : inside.t)
}

type WireMessage = Omit<Message, 'text' | 'reply_to'> &
  Sealed & { reply_to?: (Omit<ReplyPreview, 'text'> & Sealed) | null }

/**
 * A message as the screens show it: opened, its files with their links.
 * `channel_id` is its channel, or its conversation (see `asMessage`).
 */
export async function openMessage(place: Place, wire: WireMessage): Promise<Message> {
  // Nothing sealed: a call's line (ADR 0110), or a message from before sealing.
  if (!wire.ciphertext) {
    const plain = { ...wire, text: (wire as Partial<Message>).text ?? '' } as Message
    return neverSealed(wire, wire.author) ? { ...plain, text: '', forged: true } : plain
  }
  const opened = await openInside(place, wire.channel_id, wire)
  const forged = notTheirs(opened, wire.author)
  const inside = forged ? null : opened
  const links = new Map((wire.attachments ?? []).map((a) => [a.id, a.url]))
  const { ciphertext: _c, key_version: _v, reply_to, ...rest } = wire
  let reply: ReplyPreview | null | undefined = reply_to as ReplyPreview | null | undefined
  if (reply_to?.ciphertext) {
    const { ciphertext: _rc, key_version: _rv, ...preview } = reply_to
    const quoted = await openInside(place, wire.channel_id, reply_to)
    const inside = notTheirs(quoted, reply_to.author) ? null : quoted
    reply = {
      ...preview,
      text: inside?.t ?? '',
      // A voice message's reply says so (ADR 0046).
      ...(inside?.a?.some(isVoice) ? { voice: true } : {}),
      ...(inside?.s ? { sticker: true } : {}),
    }
  } else if (reply_to && neverSealed(reply_to, reply_to.author))
    reply = { ...reply, text: '' } as ReplyPreview
  return {
    ...rest,
    reply_to: reply,
    text: inside?.t ?? '',
    ...(wire.poll ? { poll: { ...wire.poll, choices: inside?.p ?? [] } } : {}),
    ...(inside?.l ? { link: openedLink(inside.l, links) } : {}),
    ...(inside?.f ? { forwarded: openedForward(inside.f) } : {}),
    ...(inside?.s ? { sticker: inside.s } : {}),
    attachments: (inside?.a ?? []).map((a) => ({ ...a, url: links.get(a.id) })),
    ...(forged ? { forged } : inside ? {} : { locked: true }),
  }
}

/** Messages of a community's channels as they came from the server, opened. */
export const openChannelMessages = (communityId: string, wire: Message[]) =>
  Promise.all(
    wire.map((m) => openMessage({ kind: 'community', id: communityId }, m as WireMessage)),
  )

/** Fingerprints of the searched words, for every key version this device holds. */
export async function searchTokens(place: Place, terms: string[]) {
  const ring = await keyring(place)
  const out: Record<string, string[]> = {}
  for (const [version, key] of ring.keys)
    out[version] = await Promise.all(
      terms.map((t) => fingerprint(key.search, [...t].slice(0, MAX_PREFIX).join(''))),
    )
  return out
}

/** Sends again once if the place's key changed meanwhile. */
async function withFreshKey<T>(place: Place, act: () => Promise<T>): Promise<T> {
  try {
    return await act()
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e
    await refreshKeyring(place)
    return act()
  }
}

/** An edit keeps the card while the text still has its link. */
const keptCard = (card: LinkPreview | undefined, text: string) =>
  card && text.includes(card.url) ? card : undefined

function fileIds(mentions: Mentions) {
  const files = [
    ...(mentions.attachments ?? []),
    ...(mentions.link?.image ? [mentions.link.image] : []),
  ]
  return files.length > 0 ? files.map((a) => ({ id: a.id })) : undefined
}

/** What a poll seals beside its text: its options, or a group post's note (ADR 0118). */
const sealedWords = (poll: Mentions['poll']) =>
  !poll ? undefined : isGroupDraft(poll) ? (poll.note ? [poll.note] : undefined) : poll.options

const sealedBody = (mentions: Mentions) => ({
  mentions: mentions.mentions,
  mention: mentions.mention,
  reply_to: mentions.reply_to,
  // Only the ids: names, types and keys are inside the ciphertext. A link
  // preview's picture is one of them (ADR 0041).
  attachments: fileIds(mentions),
  // Only the shape: the options' words (a group post's note) are inside the ciphertext.
  ...(mentions.poll
    ? {
        poll: isGroupDraft(mentions.poll)
          ? { kind: 'lfg' as const, size: mentions.poll.size, starts_at: mentions.poll.starts_at }
          : {
              options: mentions.poll.options.length,
              multiple: mentions.poll.multiple,
              duration: mentions.poll.duration,
            },
      }
    : {}),
})

/** How a place's messages reach the server, sealed. */
type Transport = Omit<MessageApi, 'send' | 'edit' | 'history'> & {
  sendSealed: (where: string, body: SealedBody) => Promise<Message>
  editSealed: (messageId: string, body: SealedBody) => Promise<Message>
  versions: (messageId: string) => Promise<MessageVersion[]>
}

const CHANNEL: Transport = {
  list: listMessages,
  sendSealed,
  editSealed,
  remove: deleteMessage,
  markRead,
  react: reactToMessage,
  reactors: listReactors,
  vote: votePoll,
  endPoll,
  pollVoters: listPollVoters,
  pins: listPins,
  files: listWithFiles,
  pin: pinMessage,
  versions: messageHistory,
}

const conversationTransport = (): Transport => ({
  ...conversationApi,
  sendSealed: sendConversationSealed,
  editSealed: editConversationSealed,
  versions: conversationMessageHistory,
})

const apis = new Map<string, MessageApi>()

/**
 * A thread's transport (ADR 0040): its pages, with the message it hangs from
 * at the start; replies go into it; its own read position; no pins.
 */
const threadTransport = (root: string): Transport => ({
  ...CHANNEL,
  list: async (id, cursor) => {
    const page = await listThreadMessages(id, root, cursor)
    const first = !page.has_more && page.root ? [page.root] : []
    return { ...page, messages: [...first, ...page.messages] }
  },
  sendSealed: (id, body) => sendSealed(id, { ...body, thread: root }),
  markRead: (id, messageId) =>
    messageId === root ? Promise.resolve() : markThreadRead(id, root, messageId),
  pins: () => Promise.resolve([]),
  files: undefined,
})

/** The message functions of `where` in `place`, sealing and opening. */
function sealedApi(
  place: Place,
  where: string,
  transport: Transport,
  tag = '',
  thread?: string,
): MessageApi {
  const cacheKey = `${place.kind}:${place.id}/${where}${tag}`
  const cached = apis.get(cacheKey)
  if (cached) return cached
  // The files of the messages shown, so an edit keeps them inside the new ciphertext.
  const files = new Map<string, AttachmentMeta[]>()
  // And their link cards (ADR 0041), kept while the link stays in the text.
  const cards = new Map<string, LinkPreview>()
  const open = async (m: Message) => {
    const opened = await openMessage(place, m as WireMessage)
    if (opened.attachments?.length) files.set(opened.id, opened.attachments)
    if (opened.link) cards.set(opened.id, opened.link)
    return opened
  }
  const api: MessageApi = {
    ...transport,
    scheduling: { place, where, ...(thread ? { thread } : {}) },
    history: async (messageId) =>
      Promise.all(
        (await transport.versions(messageId)).map(
          async ({ written_at, replaced_at, ...sealed }) => ({
            text: await openText(place, where, sealed).catch(() => null),
            written_at,
            replaced_at,
          }),
        ),
      ),
    historyShownTo: place.kind === 'community' ? 'moderators' : 'author',
    list: async (id, before) => {
      const page = await transport.list(id, before)
      return { ...page, messages: await Promise.all(page.messages.map(open)) }
    },
    send: (id, text, mentions = {}) => {
      // One number however often it is asked for (ADR 0196).
      const client_id = mentions.id ?? crypto.randomUUID()
      return withFreshKey(place, async () =>
        open(
          await transport.sendSealed(id, {
            ...(await sealMessage(
              place,
              where,
              text,
              mentions.attachments,
              sealedWords(mentions.poll),
              mentions.link,
              mentions.forwarded,
              mentions.sticker,
            )),
            ...sealedBody(mentions),
            client_id,
          }),
        ),
      )
    },
    edit: (messageId, text, mentions = {}) =>
      withFreshKey(place, async () =>
        open(
          await transport.editSealed(messageId, {
            ...(await sealMessage(
              place,
              where,
              text,
              files.get(messageId),
              undefined,
              keptCard(cards.get(messageId), text),
            )),
            ...sealedBody(mentions),
          }),
        ),
      ),
    pins: async (id) => Promise.all((await transport.pins(id)).map(open)),
    files:
      transport.files &&
      (async (id, before) => {
        const page = await transport.files!(id, before)
        return { ...page, messages: await Promise.all(page.messages.map(open)) }
      }),
  }
  apis.set(cacheKey, api)
  return api
}

/** A community text channel's message functions (ADR 0030). */
export const channelApi = (communityId: string, channelId: string) =>
  sealedApi({ kind: 'community', id: communityId }, channelId, CHANNEL)

/** A thread's message functions: sealed as its channel's messages (ADR 0040). */
export const threadApi = (communityId: string, channelId: string, rootId: string) =>
  sealedApi(
    { kind: 'community', id: communityId },
    channelId,
    threadTransport(rootId),
    `#${rootId}`,
    rootId,
  )

/** A conversation's message functions (ADR 0031). */
export const conversationMessages = (conversationId: string) =>
  sealedApi({ kind: 'conversation', id: conversationId }, conversationId, conversationTransport())
