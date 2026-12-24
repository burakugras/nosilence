// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import { confirmAction } from '../ui/confirm'
import { useScreenShare, useStreamSlot } from '../voice/screenShare'
import { resizeStage, useStageShare } from '../voice/stage'
import { useWatch } from '../watch/watchTogether'
import {
  beginStroke,
  clearBoard,
  COLORS,
  endBoard,
  endStroke,
  eraseStrokes,
  extendStroke,
  getStrokes,
  hideBoard,
  nameOf,
  SCALE,
  strokesAt,
  undo,
  useBoard,
  WIDTH,
  type Stroke,
} from './board'

/** How long a finished line keeps its author's name. */
const TAG_MS = 1500

/**
 * The call's whiteboard (ADR 0133), in the stream's place over the page's
 * main column. A screen being watched, or a video played together, takes
 * the place instead.
 */
export function BoardView() {
  const { t } = useTranslation()
  const { board, open, version } = useBoard()
  const { watching } = useScreenShare()
  const slot = useStreamSlot()
  const box = useRef<HTMLElement>(null)
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const [color, setColor] = useState(0)
  const [size, setSize] = useState<Stroke['size']>('thin')
  // A video played together goes first; the board waits behind it.
  const video = !!useWatch().session
  const shown = !!board && open && !watching && !video && !!slot
  useStageShare(shown ? slot : null)

  // Ctrl+Z takes back the user's last line.
  useEffect(() => {
    if (!shown) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const target = e.target as HTMLElement | null
        if (target?.closest('input, textarea, [contenteditable="true"]')) return
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown])

  if (!shown || !board || !slot) return null
  return createPortal(
    <section className="stream-view board-view" aria-label={t('board.whiteboard')} ref={box}>
      <header className="stream-view-header">
        <span className="watch-pill board-pill" aria-hidden="true">
          <Icon name="edit" />
        </span>
        <strong>
          {t('board.whiteboard')}
          <span className="watch-host">{t('board.openedBy', { name: board.name })}</span>
        </strong>
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.fullScreen')}
          title={t('voice.fullScreen')}
          onClick={() => void box.current?.requestFullscreen?.().catch(() => {})}
        >
          <Icon name="fullscreen" />
        </button>
        <button
          type="button"
          className="board-end"
          title={t('board.endForEveryone')}
          onClick={async () => {
            if (await confirmAction(t('board.endTheWhiteboard'), t('board.end'))) endBoard()
          }}
        >
          {t('board.endForEveryone')}
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={t('board.hide')}
          title={t('board.hide')}
          onClick={hideBoard}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="board-tools" role="toolbar" aria-label={t('board.tools')}>
        <div className="board-group">
          <button
            type="button"
            className="icon-button"
            aria-pressed={tool === 'pen'}
            aria-label={t('board.pen')}
            title={t('board.pen')}
            onClick={() => setTool('pen')}
          >
            <Icon name="edit" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-pressed={tool === 'eraser'}
            aria-label={t('board.eraser')}
            title={t('board.eraserHint')}
            onClick={() => setTool('eraser')}
          >
            <Icon name="eraser" />
          </button>
        </div>
        <div className="board-group" role="radiogroup" aria-label={t('board.colour')}>
          {COLORS.map((c, i) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === i}
              aria-label={t(`board.colours.${c}`)}
              title={t(`board.colours.${c}`)}
              className="board-swatch"
              style={{ background: `var(--board-${c})` }}
              onClick={() => {
                setColor(i)
                setTool('pen')
              }}
            />
          ))}
        </div>
        <div className="board-group" role="radiogroup" aria-label={t('board.thickness')}>
          {(['thin', 'thick'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={size === s}
              aria-label={t(`board.${s}`)}
              title={t(`board.${s}`)}
              className={`icon-button board-size ${s}`}
              onClick={() => {
                setSize(s)
                setTool('pen')
              }}
            >
              <span aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="board-group">
          <button
            type="button"
            className="icon-button"
            aria-label={t('board.undo')}
            title={t('board.undoHint')}
            onClick={undo}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('board.clear')}
            title={t('board.clear')}
            onClick={async () => {
              if (await confirmAction(t('board.clearForEveryone'), t('board.clear'))) clearBoard()
            }}
          >
            <Icon name="trash" />
          </button>
        </div>
      </div>
      <Canvas tool={tool} color={color} size={size} version={version} />
      <div
        className="stream-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('voice.resizeTheStream')}
        title={t('voice.dragToResize')}
        onPointerDown={(e) => resizeStage(slot, e)}
      />
    </section>,
    slot,
  )
}

function Canvas({
  tool,
  color,
  size,
  version,
}: {
  tool: 'pen' | 'eraser'
  color: number
  size: Stroke['size']
  version: number
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<string | null>(null)
  const [width, setWidth] = useState(0)
  const [tags, setTags] = useState<{ id: string; name: string; x: number; y: number }[]>([])
  // Bumped by the theme changing and by names fading: draws again.
  const [frame, tick] = useState(0)

  // The canvas follows its box (and the screen's pixel density).
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const observer = new ResizeObserver(() => setWidth(canvas.clientWidth))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  // The theme changing redraws (ink is the text colour).
  useEffect(() => {
    const observer = new MutationObserver(() => tick((n) => n + 1))
    observer.observe(document.documentElement, { attributes: true })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !width) return
    const frame = requestAnimationFrame(() => {
      const ratio = window.devicePixelRatio || 1
      const w = Math.round(width * ratio)
      const h = Math.round(((width * 9) / 16) * ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const css = getComputedStyle(canvas)
      const inks = COLORS.map((c) => css.getPropertyValue(`--board-${c}`).trim() || '#888')
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const now = Date.now()
      const live: typeof tags = []
      for (const s of getStrokes()) {
        drawStroke(ctx, s, w, h, inks[s.color])
        const p = s.points
        if (p.length >= 2 && (!s.done || now - (s.doneAt ?? 0) < TAG_MS)) {
          live.push({
            id: s.id,
            name: nameOf(s.by),
            x: p[p.length - 2] / SCALE,
            y: p[p.length - 1] / SCALE,
          })
        }
      }
      setTags(live)
    })
    return () => cancelAnimationFrame(frame)
  }, [version, width, frame])

  // Names fade once their lines are done.
  useEffect(() => {
    if (!tags.length) return
    const timer = window.setTimeout(() => tick((n) => n + 1), 400)
    return () => window.clearTimeout(timer)
  })

  const at = (e: ReactPointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * SCALE)
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)] as const
  }
  const erase = (e: ReactPointerEvent) => {
    const [x, y] = at(e)
    const ids = strokesAt(x, y, SCALE * 0.012)
    if (ids.length) eraseStrokes(ids)
  }

  return (
    <div className="board-paper">
      <div className="board-sheet">
        <canvas
          ref={ref}
          className={tool === 'eraser' ? 'board-canvas erasing' : 'board-canvas'}
          aria-label={t('board.drawingArea')}
          role="img"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            if (tool === 'eraser') {
              drawing.current = 'eraser'
              return erase(e)
            }
            const [x, y] = at(e)
            drawing.current = beginStroke(color, size, x, y)
          }}
          onPointerMove={(e) => {
            const id = drawing.current
            if (!id) return
            if (id === 'eraser') return erase(e)
            for (const p of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
              const r = ref.current!.getBoundingClientRect()
              const x = Math.round(Math.max(0, Math.min(1, (p.clientX - r.left) / r.width)) * SCALE)
              const y = Math.round(Math.max(0, Math.min(1, (p.clientY - r.top) / r.height)) * SCALE)
              if (!extendStroke(id, x, y)) {
                drawing.current = null
                break
              }
            }
          }}
          onPointerUp={() => {
            if (drawing.current && drawing.current !== 'eraser') endStroke(drawing.current)
            drawing.current = null
          }}
          onPointerCancel={() => {
            if (drawing.current && drawing.current !== 'eraser') endStroke(drawing.current)
            drawing.current = null
          }}
        />
        {tags.map((tag) => (
          <span
            key={tag.id}
            className="board-tag"
            aria-hidden="true"
            style={{ left: `${tag.x * 100}%`, top: `${tag.y * 100}%` }}
          >
            {tag.name}
          </span>
        ))}
      </div>
    </div>
  )
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number, ink: string) {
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
