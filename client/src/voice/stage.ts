// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The place above the chat where a watched screen (ADR 0026) or a large
 * camera video (ADR 0044) is shown, and how much of the column it takes.
 */
import { useEffect, type PointerEvent } from 'react'

/**
 * The share of the column the stream (or a large camera video, ADR 0044)
 * takes: kept on this device, 25 % to 80 %.
 */
export function useStageShare(slot: HTMLElement | null) {
  useEffect(() => {
    if (slot) slot.style.setProperty('--stream-share', `${readShare() * 100}%`)
  }, [slot])
}

/** Dragging the bar under the stream shares the column between it and the chat. */
export function resizeStage(slot: HTMLElement, e: PointerEvent<HTMLDivElement>) {
  const main = slot.parentElement
  if (!main) return
  e.currentTarget.setPointerCapture(e.pointerId)
  const box = main.getBoundingClientRect()
  let share = readShare()
  const move = (m: globalThis.PointerEvent) => {
    share = Math.min(MAX_SHARE, Math.max(MIN_SHARE, (m.clientY - box.top) / box.height))
    slot.style.setProperty('--stream-share', `${share * 100}%`)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    try {
      localStorage.setItem(SHARE_KEY, String(share))
    } catch {
      // Not kept: fine for this session.
    }
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

const SHARE_KEY = 'nosilence.stream-share'
const MIN_SHARE = 0.25
const MAX_SHARE = 0.8

function readShare() {
  try {
    const v = Number(localStorage.getItem(SHARE_KEY))
    return v >= MIN_SHARE && v <= MAX_SHARE ? v : 0.55
  } catch {
    return 0.55
  }
}
