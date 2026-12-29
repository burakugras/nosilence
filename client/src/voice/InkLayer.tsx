// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import {
  beginLine,
  endLine,
  extendLine,
  linesOn,
  nameOf,
  PENS,
  pictureIn,
  SCALE,
  strength,
  undoLine,
  useInk,
  type Line,
} from './streamInk'

/** A line's width and the "look here" ring, as shares of the picture's width. */
const WIDTH = 0.0055
const RING = 0.028

function draw(
  ctx: CanvasRenderingContext2D,
  l: Line,
  w: number,
  h: number,
  ink: string,
  edge: string,
  name: string,
) {
  const p = l.points
  const x = (i: number) => (p[i] / SCALE) * w
  const y = (i: number) => (p[i + 1] / SCALE) * h
  const width = Math.max(2, WIDTH * w)
  const ring = p.length === 2
  // One point under a hand still down may become a line.
  if (ring && !l.done) return
  // A dark edge: the line shows on any picture.
  for (const [color, more] of [
    [edge, width * 0.8],
    [ink, 0],
  ] as const) {
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = width + more
    ctx.beginPath()
    if (ring) {
      ctx.arc(x(0), y(0), Math.max(12, RING * w), 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x(0), y(0), (width + more) * 0.7, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.moveTo(x(0), y(0))
    for (let i = 2; i < p.length - 2; i += 2)
      ctx.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 2)) / 2, (y(i) + y(i + 2)) / 2)
    ctx.lineTo(x(p.length - 2), y(p.length - 2))
    ctx.stroke()
  }
  if (!name) return
  const size = Math.max(11 * (window.devicePixelRatio || 1), w * 0.017)
  ctx.font = `700 ${size}px Inter, sans-serif`
  const gap = ring ? Math.max(12, RING * w) + size * 0.6 : size * 0.6
  const long = ctx.measureText(name).width
  const end = p.length - 2
  // At the picture's right edge the name goes to the other side.
  const left = x(end) + gap + long > w ? x(end) - gap - long : x(end) + gap
  const top = Math.max(size, y(end) + (ring ? size * 0.35 : -size * 0.5))
  ctx.lineWidth = size * 0.2
  ctx.strokeStyle = edge
  ctx.strokeText(name, left, top)
  ctx.fillStyle = ink
  ctx.fillText(name, left, top)
}

/**
 * What is drawn on `on`'s stream (ADR 0182), over the picture itself and not
 * the black beside it. With `pen` the pointer draws: a line, or, pressed
 * without moving, a ring that says "look here".
 */
export function InkLayer({ on, self, pen }: { on: string; self: string; pen?: number }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const version = useInk()
  const [place, setPlace] = useState({ left: 0, top: 0, width: 0, height: 0 })

  // The canvas lies on the picture, wherever the stage and its size put it.
  useEffect(() => {
    const video = ref.current?.parentElement?.querySelector<HTMLVideoElement>('.stream-video')
    if (!video) return
    const measure = () => {
      const p = pictureIn(
        { width: video.clientWidth, height: video.clientHeight },
        { w: video.videoWidth, h: video.videoHeight },
      )
      setPlace({ ...p, left: video.offsetLeft + p.left, top: video.offsetTop + p.top })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(video)
    video.addEventListener('resize', measure)
    video.addEventListener('loadedmetadata', measure)
    return () => {
      observer.disconnect()
      video.removeEventListener('resize', measure)
      video.removeEventListener('loadedmetadata', measure)
    }
  }, [])

  // Draws while something is there; still otherwise.
  useEffect(() => {
    const canvas = ref.current
    // The window the canvas is in: the app's own does not draw while minimised.
    const win = canvas?.ownerDocument.defaultView
    if (!canvas || !win || !place.width) return
    let frame = 0
    const paint = () => {
      const ratio = win.devicePixelRatio || 1
      const w = Math.round(place.width * ratio)
      const h = Math.round(place.height * ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, w, h)
      const now = Date.now()
      const lines = linesOn(on, now)
      if (!lines.length) return
      const css = win.getComputedStyle(canvas)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const l of lines) {
        ctx.globalAlpha = strength(l, now)
        const ink = css.getPropertyValue(`--pen-${PENS[l.pen]}`).trim() || '#ffffff'
        const edge = css.getPropertyValue('--pen-edge').trim() || '#000000'
        draw(ctx, l, w, h, ink, edge, l.by === self ? '' : nameOf(l.by))
      }
      ctx.globalAlpha = 1
      frame = win.requestAnimationFrame(paint)
    }
    frame = win.requestAnimationFrame(paint)
    return () => win.cancelAnimationFrame(frame)
  }, [version, place, on, self])

  // The pen put down, or the stage gone, in the middle of a line.
  const able = pen !== undefined
  useEffect(() => () => endLine(), [able])

  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    const share = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * SCALE)
    return [share((e.clientX - r.left) / r.width), share((e.clientY - r.top) / r.height)] as const
  }
  const stop = () => {
    drawing.current = false
    endLine()
  }

  return (
    <canvas
      ref={ref}
      className={able ? 'ink-layer able' : 'ink-layer'}
      style={place}
      {...(able ? { role: 'img', 'aria-label': t('voice.drawOnIt') } : { 'aria-hidden': true })}
      onPointerDown={(e: PointerEvent<HTMLCanvasElement>) => {
        if (pen === undefined || e.button !== 0) return
        e.currentTarget.setPointerCapture?.(e.pointerId)
        drawing.current = beginLine(on, pen, ...at(e))
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return
        const all = e.nativeEvent.getCoalescedEvents?.() ?? []
        for (const p of all.length ? all : [e.nativeEvent]) extendLine(...at(p))
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
    />
  )
}

/** The pens, under the picture's lower edge while drawing. */
export function InkTools({ pen, choose }: { pen: number; choose: (pen: number) => void }) {
  const { t } = useTranslation()
  return (
    <div className="ink-tools" role="toolbar" aria-label={t('board.tools')}>
      <div role="radiogroup" aria-label={t('board.colour')}>
        {PENS.map((p, i) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={pen === i}
            aria-label={p === 'white' ? t('voice.penWhite') : t(`board.colours.${p}`)}
            title={p === 'white' ? t('voice.penWhite') : t(`board.colours.${p}`)}
            onClick={() => choose(i)}
          >
            <span style={{ background: `var(--pen-${p})` }} aria-hidden="true" />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label={t('board.undo')}
        title={t('board.undoHint')}
        onClick={undoLine}
      >
        <Icon name="undo" />
      </button>
    </div>
  )
}
