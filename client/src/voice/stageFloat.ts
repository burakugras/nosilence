// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The small stage's place and size (ADR 0163): one of the page's four
 * corners, and a width. Kept on this device: they belong to a screen.
 */
import { useSyncExternalStore } from 'react'

export const CORNERS = ['bottom-right', 'bottom-left', 'top-left', 'top-right'] as const
export type Corner = (typeof CORNERS)[number]
export type StageFloat = { corner: Corner; width: number }

export const FLOAT_WIDTH = { least: 260, most: 720, usual: 320 }

const KEY = 'nosilence.stage-float'
const USUAL: StageFloat = { corner: 'bottom-right', width: FLOAT_WIDTH.usual }

const within = (width: number) =>
  Math.round(Math.min(FLOAT_WIDTH.most, Math.max(FLOAT_WIDTH.least, width)))

function read(): StageFloat {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StageFloat>
    return {
      corner: CORNERS.find((c) => c === kept.corner) ?? USUAL.corner,
      width: Number.isFinite(kept.width) ? within(kept.width!) : USUAL.width,
    }
  } catch {
    return USUAL
  }
}

let now: StageFloat | undefined
const listeners = new Set<() => void>()

export const getStageFloat = () => (now ??= read())

/** `keep` false: shown only, while it is being dragged. */
export function setStageFloat(change: Partial<StageFloat>, keep = true) {
  const next = { ...getStageFloat(), ...change }
  now = { ...next, width: within(next.width) }
  listeners.forEach((l) => l())
  if (!keep) return
  try {
    localStorage.setItem(KEY, JSON.stringify(now))
  } catch {
    // Not stored: it lasts until the app restarts.
  }
}

/** The corner an arrow key leads to from `corner`. */
export function cornerTowards(corner: Corner, key: string): Corner | undefined {
  const [v, h] = corner.split('-')
  if (key === 'ArrowUp') return `top-${h}` as Corner
  if (key === 'ArrowDown') return `bottom-${h}` as Corner
  if (key === 'ArrowLeft') return `${v}-left` as Corner
  if (key === 'ArrowRight') return `${v}-right` as Corner
}

export const useStageFloat = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, getStageFloat)

/** Tests: as if the app had just started. */
export function resetStageFloat() {
  now = undefined
}
