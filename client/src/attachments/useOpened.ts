// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { open, type AttachmentMeta } from './files'

/** A local link to a file, decrypted once `now`; until then nothing. */
export function useOpened(meta: AttachmentMeta, now: boolean) {
  const [got, setGot] = useState<{ id: string; src?: string }>()
  useEffect(() => {
    if (!now) return
    let live = true
    open(meta)
      .then((src) => live && setGot({ id: meta.id, src }))
      .catch(() => live && setGot({ id: meta.id }))
    return () => {
      live = false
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
