// SPDX-License-Identifier: AGPL-3.0-only
/**
 * End-to-end encrypted channel messages (ADR 0030). The app seals the text
 * and the files' descriptions (with their keys) with the community's key;
 * the server stores and relays the ciphertext with the key version, plus a
 * blind index for search: keyed fingerprints of word starts.
 *
 * Messages are opened here, at the edge, so the screens keep working with
 * plain `Message`s. A message whose key has not reached the user yet shows
 * as locked.
 */
import type { AttachmentMeta } from '../attachments/files'
import { ApiError } from '../api/http'
import {
  deleteMessage,
  editSealed,
  listMessages,
  listPins,
  listReactors,
  markRead,
  pinMessage,
  reactToMessage,
  sendSealed,
  type Mentions,
  type Message,
  type ReplyPreview,
} from '../api/messages'
import type { MessageApi } from '../communities/TextChannel'
import { fold } from '../search/terms'
import { fromBase64, toBase64 } from './base64'
import { keyring, refreshKeyring, sendingKey, versionKey } from './communityKeys'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** A message as the server sends it: plain (`text`) or sealed. */
export type Sealed = { ciphertext?: string; key_version?: number; text?: string }

/** What travels inside the ciphertext. */
type Inside = { v: 1; t: string; a?: Omit<AttachmentMeta, 'url'>[] }

/** Bound into every message: it cannot be moved to another channel. */
const messageContext = (channelId: string) => encoder.encode(`nosilence message v1|${channelId}`)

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

/** Seals a message for a channel with the community's sending key. */
export async function sealMessage(
  communityId: string,
  channelId: string,
  text: string,
  attachments: AttachmentMeta[] = [],
) {
  const { version, key } = await sendingKey(communityId)
  const inside: Inside = {
    v: 1,
    t: text,
    ...(attachments.length > 0 ? { a: attachments.map(({ url: _url, ...meta }) => meta) } : {}),
  }
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE))
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: messageContext(channelId) },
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
    search_tokens: await indexTokens(key.search, text),
  }
}

/** Opens a sealed content; null when this device lacks its key, or it was changed. */
async function openInside(communityId: string, channelId: string, sealed: Sealed) {
  if (!sealed.ciphertext || sealed.key_version === undefined) return null
  const key = await versionKey(communityId, sealed.key_version).catch(() => undefined)
  if (!key) return null
  try {
    const bytes = fromBase64(sealed.ciphertext)
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.slice(0, NONCE),
        additionalData: messageContext(channelId),
      },
      key.message,
      bytes.slice(NONCE),
    )
    const inside = JSON.parse(decoder.decode(plain)) as Inside
    return inside.v === 1 ? inside : null
  } catch {
    return null
  }
}

/** The text of a sealed (or plain) content, or null if it cannot be opened yet. */
export async function openText(communityId: string, channelId: string, sealed: Sealed) {
  if (sealed.text !== undefined && !sealed.ciphertext) return sealed.text
  return (await openInside(communityId, channelId, sealed))?.t ?? null
}

type WireMessage = Omit<Message, 'text' | 'reply_to'> &
  Sealed & { reply_to?: (Omit<ReplyPreview, 'text'> & Sealed) | null }

/** A message as the screens show it: opened, its files with their links. */
export async function openMessage(communityId: string, wire: WireMessage): Promise<Message> {
  if (!wire.ciphertext) return wire as Message
  const inside = await openInside(communityId, wire.channel_id, wire)
  const links = new Map((wire.attachments ?? []).map((a) => [a.id, a.url]))
  const { ciphertext: _c, key_version: _v, reply_to, ...rest } = wire
  let reply: ReplyPreview | null | undefined = reply_to as ReplyPreview | null | undefined
  if (reply_to?.ciphertext) {
    const { ciphertext: _rc, key_version: _rv, ...preview } = reply_to
    reply = {
      ...preview,
      text: (await openText(communityId, wire.channel_id, reply_to)) ?? '',
    }
  }
  return {
    ...rest,
    reply_to: reply,
    text: inside?.t ?? '',
    attachments: (inside?.a ?? []).map((a) => ({ ...a, url: links.get(a.id) })),
    ...(inside ? {} : { locked: true }),
  }
}

/** Fingerprints of the searched words, for every key version this device holds. */
export async function searchTokens(communityId: string, terms: string[]) {
  const ring = await keyring(communityId)
  const out: Record<string, string[]> = {}
  for (const [version, key] of ring.keys)
    out[version] = await Promise.all(
      terms.map((t) => fingerprint(key.search, [...t].slice(0, MAX_PREFIX).join(''))),
    )
  return out
}

/** Sends again once if the community's key changed meanwhile. */
async function withFreshKey<T>(communityId: string, act: () => Promise<T>): Promise<T> {
  try {
    return await act()
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e
    await refreshKeyring(communityId)
    return act()
  }
}

const sealedBody = (mentions: Mentions) => ({
  mentions: mentions.mentions,
  mention: mentions.mention,
  reply_to: mentions.reply_to,
  // Only the ids: names, types and keys are inside the ciphertext.
  attachments: mentions.attachments?.map((a) => ({ id: a.id })),
})

const apis = new Map<string, MessageApi>()

/** The message functions of a community text channel, sealing and opening. */
export function channelApi(communityId: string, channelId: string): MessageApi {
  const cached = apis.get(`${communityId}/${channelId}`)
  if (cached) return cached
  // The files of the messages shown, so an edit keeps them inside the new ciphertext.
  const files = new Map<string, AttachmentMeta[]>()
  const open = async (m: Message) => {
    const opened = await openMessage(communityId, m as WireMessage)
    if (opened.attachments?.length) files.set(opened.id, opened.attachments)
    return opened
  }
  const api: MessageApi = {
    list: async (id, before) => {
      const page = await listMessages(id, before)
      return { ...page, messages: await Promise.all(page.messages.map(open)) }
    },
    send: (id, text, mentions = {}) =>
      withFreshKey(communityId, async () =>
        open(
          await sendSealed(id, {
            ...(await sealMessage(communityId, id, text, mentions.attachments)),
            ...sealedBody(mentions),
          }),
        ),
      ),
    edit: (messageId, text, mentions = {}) =>
      withFreshKey(communityId, async () =>
        open(
          await editSealed(messageId, {
            ...(await sealMessage(communityId, channelId, text, files.get(messageId))),
            ...sealedBody(mentions),
          }),
        ),
      ),
    remove: deleteMessage,
    markRead,
    react: reactToMessage,
    reactors: listReactors,
    pins: async (id) => Promise.all((await listPins(id)).map(open)),
    pin: pinMessage,
  }
  apis.set(`${communityId}/${channelId}`, api)
  return api
}
