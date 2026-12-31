// SPDX-License-Identifier: AGPL-3.0-only
import { COLORS, getStrokes, SCALE, WIDTH, type Stroke } from './board'

/** The theme's inks for the board's colours, read off an element under it. */
export function inksOf(el: Element) {
  const css = getComputedStyle(el)
  return COLORS.map((c) => css.getPropertyValue(`--board-${c}`).trim() || '#888')
}

/** Draws a line on a canvas `w` by `h` pixels. */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  s: Stroke,
  w: number,
  h: number,
  ink: string,
) {
  const p = s.points
  if (p.length < 2) return
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = Math.max(1, WIDTH[s.size] * w)
  const x = (i: number) => (p[i] / SCALE) * w
  const y = (i: number) => (p[i + 1] / SCALE) * h
  if (p.length === 2) {
    ctx.beginPath()
    ctx.arc(x(0), y(0), ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  // Smoothed through the midpoints between points.
  ctx.beginPath()
  ctx.moveTo(x(0), y(0))
  for (let i = 2; i < p.length - 2; i += 2) {
    ctx.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 2)) / 2, (y(i) + y(i + 2)) / 2)
  }
  ctx.lineTo(x(p.length - 2), y(p.length - 2))
  ctx.stroke()
}

/** The picture's size: a 16:9 board, sharp on a large screen. */
export const PICTURE_WIDTH = 1920
export const PICTURE_HEIGHT = 1080

/**
 * The board as a PNG picture (ADR 0135), in the colours it has on screen:
 * `el` is an element under the board, for the theme's paper and inks.
 */
export async function boardPicture(el: Element): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = PICTURE_WIDTH
  canvas.height = PICTURE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  const paper = getComputedStyle(el).getPropertyValue('--board-paper').trim() || '#ffffff'
  const inks = inksOf(el)
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, PICTURE_WIDTH, PICTURE_HEIGHT)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of getStrokes()) drawStroke(ctx, s, PICTURE_WIDTH, PICTURE_HEIGHT, inks[s.color])
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/png'),
  )
}

/** The picture's file name: "Whiteboard 2026-12-24 21.30.png" (local time). */
export function pictureName(label: string, at = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `${label} ${day} ${two(at.getHours())}.${two(at.getMinutes())}.png`
}

/**
 * The finished lines, painted once and kept: a board in use changes with every
 * point, and drawing thousands of lines again each time made a full one stick
 * (ADR 0204). Only new lines are added; it starts over when one was taken
 * away, or the size or the colours changed.
 */
export function finishedLayer() {
  const canvas = document.createElement('canvas')
  let drawn = new Set<Stroke>()
  let look = ''
  return {
    canvas,
    /** Brings it up to date; returns how many lines it had to draw. */
    update(strokes: readonly Stroke[], w: number, h: number, inks: string[]) {
      const ctx = canvas.getContext('2d')
      if (!ctx) return 0
      const done = new Set(strokes.filter((s) => s.done))
      const now = `${w} ${h} ${inks.join()}`
      if (now !== look || [...drawn].some((s) => !done.has(s))) {
        look = now
        drawn = new Set()
        // Setting the size also empties it.
        canvas.width = w
        canvas.height = h
      }
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      let count = 0
      for (const s of done) {
        if (drawn.has(s)) continue
        drawStroke(ctx, s, w, h, inks[s.color])
        drawn.add(s)
        count++
      }
      return count
    },
  }
}
