// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Link previews (ADR 0041, Burak's choices): the sender's app makes the card
 * for the first link of a message and seals it into the message, so readers
 * never touch the site and the server never sees the link in a message. The
 * desktop app fetches the page itself; the web app asks the server, which
 * keeps nothing. The picture is made small here and sent as an encrypted file.
 */
import { useSyncExternalStore } from 'react'
import { postForBlob, request } from '../api/http'
import type { AttachmentMeta, Prepared } from '../attachments/files'
import { drawable } from '../attachments/pictureSize'
import { parseMessage, type Node } from '../communities/format'
import { MAX_DESCRIPTION, MAX_SITE, MAX_TITLE } from './limits'
import { desktopPreviewImage, desktopPreviewPage, isDesktop } from '../platform'

/** A card as a message carries it. */
export type LinkPreview = {
  url: string
  title: string
  description?: string
  site?: string
  image?: AttachmentMeta
}

/** A card being written: its picture not sent yet. */
export type LinkDraft = Omit<LinkPreview, 'image'> & { picture?: Prepared }

export /** The largest side of a preview's picture. */
const PICTURE_SIDE = 400

/** The first `https` link of a message, outside code and spoilers. */
export function firstLink(text: string): string | undefined {
  const inNodes = (nodes: Node[]): string | undefined => {
    for (const n of nodes) {
      if (n.type === 'link') {
        if (/^https:\/\//i.test(n.url)) return n.url
      } else if ('children' in n && n.type !== 'spoiler') {
        const found = inNodes(n.children)
        if (found) return found
      }
    }
    return undefined
  }
  for (const block of parseMessage(text)) {
    if (block.type === 'codeblock') continue
    const found = inNodes(block.type === 'list' ? block.items.flat() : block.children)
    if (found) return found
  }
  return undefined
}

const clean = (s: string | null | undefined, max: number) => {
  const text = (s ?? '').replace(/\s+/g, ' ').trim()
  const chars = [...text]
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text
}

/**
 * Reads a card from the start of a page: its Open Graph (or Twitter) title,
 * description, site name and picture, with the page's own title and
 * description as fallbacks. Null without a title.
 */
export function readCard(html: string, pageUrl: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const meta = (...keys: string[]) => {
    for (const key of keys) {
      const el = doc.querySelector(`meta[property="${key}" i], meta[name="${key}" i]`)
      const value = el?.getAttribute('content')?.trim()
      if (value) return value
    }
    return undefined
  }
  const title = clean(meta('og:title', 'twitter:title') ?? doc.title, MAX_TITLE)
  if (!title) return null
  let host = ''
  try {
    host = new URL(pageUrl).hostname.replace(/^www\./, '')
  } catch {
    // The site name stays empty.
  }
  let image: string | undefined
  const imageRef = meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src')
  try {
    const resolved = imageRef ? new URL(imageRef, pageUrl) : undefined
    if (resolved?.protocol === 'https:') image = resolved.href
  } catch {
    // No picture.
  }
  return {
    title,
    description:
      clean(meta('og:description', 'twitter:description', 'description'), MAX_DESCRIPTION) ||
      undefined,
    site: clean(meta('og:site_name') ?? host, MAX_SITE) || undefined,
    image,
  }
}

async function fetchPage(url: string) {
  return isDesktop
    ? desktopPreviewPage(url)
    : request<{ url: string; html: string }>('/api/link-preview/page', {
        method: 'POST',
        body: { url },
      })
}

async function fetchImage(url: string): Promise<Blob | null> {
  if (!isDesktop) return postForBlob('/api/link-preview/image', { url })
  const { type, data } = await desktopPreviewImage(url)
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type })
}

/** The picture made at most 400 px and saved again as WebP (a GIF stands still). */
async function smallPicture(blob: Blob): Promise<Prepared | undefined> {
  if (typeof createImageBitmap !== 'function') return undefined
  // The page chose it: it may be huge once drawn (ADR 0198).
  if (!drawable(new Uint8Array(await blob.arrayBuffer()))) return undefined
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, PICTURE_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.8))
  return out ? { blob: out, name: 'preview.webp', type: 'image/webp', width, height } : undefined
}

/** A link to a picture itself: by its name's ending. */
const PICTURE_LINK = /\.(png|jpe?g|gif|webp)$/i

/**
 * A card that says nothing the link does not: a page that shows its tags
 * only to a browser running its script names just the site ("Reddit", "X").
 */
export function saysNothing(
  card: { title: string; description?: string; image?: string; site?: string },
  url: string,
) {
  if (card.description || card.image) return false
  const title = card.title.toLowerCase()
  let host = ''
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    // Compared with the site name only.
  }
  return title === card.site?.toLowerCase() || title === host || title === host.split('.')[0]
}

/** A picture's card: its file name, its site, the picture. */
async function pictureCard(url: string, target: URL): Promise<LinkDraft | null> {
  const blob = await fetchImage(target.href)
  if (!blob) return null
  const picture = await smallPicture(blob)
  if (!picture) return null
  const file = target.pathname.split('/').pop() ?? ''
  let title = file
  try {
    title = decodeURIComponent(file)
  } catch {
    // The name as it is in the link.
  }
  const site = target.hostname.replace(/^www\./, '')
  return { url, title: clean(title, MAX_TITLE) || site, site: clean(site, MAX_SITE), picture }
}

/** Makes the card of `url`; null when the page has none or cannot be read. */
export async function makePreview(url: string): Promise<LinkDraft | null> {
  try {
    // As the network wants it: a name in other letters made ASCII
    // ("İstanbul" as %C4%B0stanbul), which the fetching side requires.
    const target = new URL(url)
    if (PICTURE_LINK.test(target.pathname)) return await pictureCard(url, target)
    const page = await fetchPage(target.href)
    const card = readCard(page.html, page.url)
    if (!card || saysNothing(card, page.url)) return null
    let picture: Prepared | undefined
    if (card.image) {
      const blob = await fetchImage(card.image).catch(() => null)
      if (blob) picture = await smallPicture(blob).catch(() => undefined)
    }
    return {
      url,
      title: card.title,
      ...(card.description ? { description: card.description } : {}),
      ...(card.site ? { site: card.site } : {}),
      ...(picture ? { picture } : {}),
    }
  } catch {
    return null
  }
}

// "Make previews for my links" (ADR 0041): on unless turned off, this device.
const KEY = 'nosilence.linkPreviews'
const listeners = new Set<() => void>()

export function previewsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setPreviewsOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Private window: the choice lasts only this page.
  }
  listeners.forEach((l) => l())
}

export const usePreviewsOn = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, previewsOn)
