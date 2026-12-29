// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { open, refusedForGood, type AttachmentMeta } from './files'

/** The store away: asked again after these (ms), then as often as the last (ADR 0186). */
const AGAIN_MS = [2000, 5000, 15_000, 30_000]

/** A local link to a file, decrypted once `now`; until then nothing. Tried again while it fails. */
export function useOpened(meta: AttachmentMeta, now: boolean) {
  const [got, setGot] = useState<{ id: string; src?: string }>()
  useEffect(() => {
    if (!now) return
    let live = true
    let timer: number | undefined
    const attempt = (n: number) =>
      open(meta)
        .then((src) => live && setGot({ id: meta.id, src }))
        .catch((e: unknown) => {
          if (!live) return
          setGot({ id: meta.id })
          if (refusedForGood(e)) return
          // Everyone at their own moment, not all at once when it is back.
          const wait = AGAIN_MS[Math.min(n, AGAIN_MS.length - 1)] * (0.8 + Math.random() * 0.4)
          timer = window.setTimeout(() => void attempt(n + 1), wait)
        })
    void attempt(0)
    return () => {
      live = false
      window.clearTimeout(timer)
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
      a.href = await open(meta)
      a.download = meta.name
      a.click()
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  return { download, state }
}
