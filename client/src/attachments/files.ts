// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Files in messages (ADR 0027). Before leaving the device a file is prepared
 * (pictures made at most 2048 px and saved again, which drops their location
 * and camera data) and encrypted (AES-GCM, a new key for each file); the
 * store only ever gets the encrypted bytes, through a signed link bound to
 * their size. The key travels with the message, so whoever may read it may
 * open the file.
 */
import { request } from '../api/http'
import type { IconName } from '../ui/Icon'
import { drawable } from './pictureSize'

/** What a message keeps of a file (and the link the server adds). */
export type AttachmentMeta = {
  id: string
  name: string
  type: string
  /** Size of the file itself (what the user sees). */
  size: number
  /** AES-GCM key and nonce, base64. */
  key: string
  iv: string
  width?: number
  height?: number
  /** A voice message (ADR 0046): its length in seconds and its waveform. */
  duration?: number
  /** 48 levels (0-255), base64: drawn on the player, sealed with the message. */
  peaks?: string
  /** A moving picture that is not a GIF: an animated PNG or WebP sticker (ADR 0065). */
  animated?: boolean
  url?: string
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_FILES = 5
/** Pictures larger than this on either side are made smaller before sending. */
const MAX_SIDE = 2048
/** Pictures saved again (location and camera data dropped); GIFs keep moving. */
const REENCODED = ['image/jpeg', 'image/png', 'image/webp']

/** Pictures the app draws; others (SVG, which is a page of its own, or HEIC) are files. */
const PICTURES = ['jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'].map((kind) => `image/${kind}`)
export const isImage = (type: string) => PICTURES.includes(type)
/** What kind of file it is, for its mark (ADR 0113): from its type, else its name. */
export type FileKind = 'pdf' | 'text' | 'audio' | 'archive' | 'other'

const ARCHIVES = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz']
const TEXTS = ['txt', 'md', 'csv', 'json', 'log', 'doc', 'docx', 'odt', 'rtf']

export function fileKind({ type, name }: Pick<AttachmentMeta, 'type' | 'name'>): FileKind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (type.startsWith('audio/')) return 'audio'
  if (ARCHIVES.includes(ext) || /zip|compressed|x-tar|x-7z|x-rar/.test(type)) return 'archive'
  if (type.startsWith('text/') || TEXTS.includes(ext)) return 'text'
  return 'other'
}

/** Each kind of file its own mark, in its own colour (`.file-kind`). */
export const KIND_ICON: Record<FileKind, IconName> = {
  pdf: 'fileText',
  text: 'fileText',
  audio: 'music',
  archive: 'fileArchive',
  other: 'file',
}

export const isVideo = (type: string) => ['video/mp4', 'video/webm'].includes(type)
/** A recorded voice message (ADR 0046), not any sound file. */
export const isVoice = (meta: Pick<AttachmentMeta, 'type' | 'peaks' | 'duration'>) =>
  meta.type.startsWith('audio/') &&
  typeof meta.peaks === 'string' &&
  typeof meta.duration === 'number'

/** "2.4 MB", "830 KB". */
export function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return t('attachments.mb', { value: (bytes / 1024 / 1024).toFixed(1) })
  return t('attachments.kb', { value: Math.max(1, Math.round(bytes / 1024)) })
}

/** Why a file cannot be sent, if it cannot. */
export const fileProblem = (file: File) =>
  file.size > MAX_FILE_BYTES ? t('attachments.isOver25Mb', { name: file.name }) : undefined

export type Prepared = {
  blob: Blob
  name: string
  type: string
  width?: number
  height?: number
  duration?: number
  peaks?: string
}

/** A picture made at most 2048 px and saved again as WebP; other files as they are. */
export async function prepare(file: File): Promise<Prepared> {
  if (!REENCODED.includes(file.type) || typeof createImageBitmap !== 'function') {
    // Too large to be drawn by those who get it (ADR 0198): a file to save.
    const shown = !isImage(file.type) || drawable(new Uint8Array(await file.arrayBuffer()))
    const type = (shown && file.type) || 'application/octet-stream'
    return { blob: file, name: file.name, type }
  }
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.86),
  )
  if (!blob) return { blob: file, name: file.name, type: file.type, width, height }
  const name = file.name.replace(/\.[^.]+$/, '') + '.webp'
  return { blob, name, type: 'image/webp', width, height }
}

const toBase64 = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** Encrypts bytes with a new key: the ciphertext, and the key and nonce (base64). */
export async function encrypt(plain: ArrayBuffer) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)
  return {
    cipher,
    key: toBase64(await crypto.subtle.exportKey('raw', key)),
    iv: toBase64(iv),
  }
}

/** An upload that does not move for this long has lost its connection (ADR 0206). */
export const STALLED_MS = 30_000

/**
 * Puts encrypted bytes in the store through a signed upload link. A slow
 * connection may take its time; one on which nothing moves any more is given
 * up, so the message can be sent again. (`fetch` does not tell the two apart.)
 */
export const putInStore = (uploadUrl: string, cipher: ArrayBuffer) =>
  new Promise<void>((resolve, reject) => {
    const put = new XMLHttpRequest()
    let stalled = 0
    const moved = () => {
      clearTimeout(stalled)
      stalled = window.setTimeout(() => put.abort(), STALLED_MS)
    }
    put.upload.onprogress = moved
    put.onloadend = () => {
      clearTimeout(stalled)
      if (put.status >= 200 && put.status < 300) resolve()
      else reject(new Error('upload failed'))
    }
    put.open('PUT', uploadUrl)
    put.send(cipher)
    moved()
  })

/** Encrypts, asks for an upload link and puts the bytes in the store. */
export const upload = async (file: File): Promise<AttachmentMeta> =>
  uploadPrepared(await prepare(file))

/** Uploads what `prepare` (or another resize, a link preview's picture) made. */
export async function uploadPrepared(p: Prepared): Promise<AttachmentMeta> {
  const plain = await p.blob.arrayBuffer()
  const { cipher, key, iv } = await encrypt(plain)
  const { id, upload_url } = await request<{ id: string; upload_url: string }>('/api/attachments', {
    method: 'POST',
    body: { bytes: cipher.byteLength },
  })
  await putInStore(upload_url, cipher)
  return {
    id,
    name: p.name,
    type: p.type,
    size: plain.byteLength,
    key,
    iv,
    ...(p.width ? { width: p.width, height: p.height } : {}),
    ...(p.peaks !== undefined ? { duration: p.duration, peaks: p.peaks } : {}),
  }
}

/** The store said no (not there, a link that is too old): asking again changes nothing. */
export const refusedForGood = (e: unknown) =>
  e instanceof Error && typeof e.cause === 'number' && e.cause >= 400 && e.cause < 500

/**
 * The type a local link gets: the sender's only for what the app shows itself.
 * Any other (a web page, an SVG) would run as a page of the app if the link
 * were opened on its own (ADR 0191).
 */
const shownType = (type: string) =>
  isImage(type) || isVideo(type) || type.startsWith('audio/') ? type : 'application/octet-stream'

/**
 * Opened files, kept for a while (a message list shows them again). Those on
 * screen, and those opened for good (emoji, stickers, sounds), stay; of the
 * rest the least recently seen go once they are more than `KEPT_BYTES`
 * together, so an app open all day does not fill the memory (ADR 0193).
 */
type OpenedFile = { link: Promise<string>; size: number; shown: number; stays: boolean }
const opened = new Map<string, OpenedFile>()
/**
 * A file is known by its key too: who names someone else's file with a key of
 * their own (a video sent into a call) does not get theirs shown in its place
 * (ADR 0204).
 */
const nameOf = (meta: AttachmentMeta) => `${meta.id} ${meta.key} ${meta.iv}`
export const KEPT_BYTES = 150 * 1024 * 1024

/** Downloads, decrypts and returns a local link (`blob:`) to the file, for good. */
export function open(meta: AttachmentMeta): Promise<string> {
  const file = opening(meta)
  file.stays = true
  return file.link
}

/** The same for as long as it is shown: `release` says it no longer is. */
export function openWhileShown(meta: AttachmentMeta) {
  const file = opening(meta)
  file.shown++
  let released = false
  return {
    link: file.link,
    release() {
      if (released) return
      released = true
      file.shown--
      // The newest among those no longer shown.
      if (file.shown === 0 && opened.get(nameOf(meta)) === file) {
        opened.delete(nameOf(meta))
        opened.set(nameOf(meta), file)
        letGo()
      }
    },
  }
}

const revoke = (file: OpenedFile) =>
  void file.link.then((link) => URL.revokeObjectURL(link)).catch(() => undefined)

function letGo() {
  const idle = [...opened].filter(([, f]) => f.shown === 0 && !f.stays)
  let bytes = idle.reduce((sum, [, f]) => sum + f.size, 0)
  for (const [id, file] of idle) {
    if (bytes <= KEPT_BYTES) return
    bytes -= file.size
    opened.delete(id)
    revoke(file)
  }
}

/** Files of deleted messages: gone at once, shown or not. */
export function forgetFiles(ids: string[]) {
  const gone = new Set(ids)
  for (const [name, file] of opened) {
    if (!gone.has(name.split(' ')[0])) continue
    opened.delete(name)
    revoke(file)
  }
}

function opening(meta: AttachmentMeta): OpenedFile {
  let file = opened.get(nameOf(meta))
  if (!file) {
    const link = (async () => {
      const res = await fetch(meta.url!)
      if (!res.ok) throw new Error('download failed', { cause: res.status })
      const key = await crypto.subtle.importKey('raw', fromBase64(meta.key), 'AES-GCM', false, [
        'decrypt',
      ])
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(meta.iv) },
        key,
        await res.arrayBuffer(),
      )
      // It would take all memory the moment it is drawn (ADR 0198).
      if (isImage(meta.type) && !drawable(new Uint8Array(plain)))
        throw new Error('not a picture to draw', { cause: 422 })
      return URL.createObjectURL(new Blob([plain], { type: shownType(meta.type) }))
    })()
    const fresh: OpenedFile = { link, size: meta.size, shown: 0, stays: false }
    file = fresh
    // A failed attempt is tried again next time.
    link.catch(() => opened.get(nameOf(meta)) === fresh && opened.delete(nameOf(meta)))
    opened.set(nameOf(meta), fresh)
  }
  return file
}

/** How much the user stores, and the quota. */
export const storageUsage = () => request<{ used: number; quota: number }>('/api/attachments/usage')
