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
