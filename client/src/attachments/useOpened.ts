// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { openWhileShown, refusedForGood, type AttachmentMeta } from './files'

/** The store away: asked again after these (ms), then as often as the last (ADR 0186). */
const AGAIN_MS = [2000, 5000, 15_000, 30_000]

/** A local link to a file, decrypted once `now`; until then nothing. Tried again while it fails. */
export function useOpened(meta: AttachmentMeta, now: boolean) {
  const [got, setGot] = useState<{ id: string; src?: string }>()
  useEffect(() => {
    if (!now) return
    let live = true
    let timer: number | undefined
    let release = () => {}
    const attempt = (n: number) => {
      const file = openWhileShown(meta)
      release = file.release
      return file.link
        .then((src) => live && setGot({ id: meta.id, src }))
        .catch((e: unknown) => {
          file.release()
          if (!live) return
          setGot({ id: meta.id })
          if (refusedForGood(e)) return
          // Everyone at their own moment, not all at once when it is back.
          const wait = AGAIN_MS[Math.min(n, AGAIN_MS.length - 1)] * (0.8 + Math.random() * 0.4)
          timer = window.setTimeout(() => void attempt(n + 1), wait)
        })
    }
    void attempt(0)
    return () => {
      live = false
      window.clearTimeout(timer)
      release()
    }
  }, [meta, now])
  // Of this file: stepping to the next one must not show the last under its name.
  const mine = got?.id === meta.id ? got : undefined
  return { src: mine?.src, failed: !!mine && !mine.src }
}

/** Saves a file to the device, decrypted here. */
export function useDownload(meta: AttachmentMeta) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function download() {
    setState('busy')
    try {
      const a = document.createElement('a')
      const file = openWhileShown(meta)
      // The browser reads it after the click.
      window.setTimeout(file.release, 60_000)
      a.href = await file.link
      a.download = meta.name
      a.click()
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  return { download, state }
}
