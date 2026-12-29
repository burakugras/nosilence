// SPDX-License-Identifier: AGPL-3.0-only
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { dragStageWindow, isDesktop, shiftStageWindow } from '../platform'
import { navigate } from '../router'
import { Icon } from '../ui/Icon'
import { callPage, useCall } from './call'
import { toggleDeafen, toggleMute, useControls } from './callState'
import { useStagePlace, useStreamSlot } from './screenShare'
import { resizeStage, useStageShare } from './stage'
import {
  CORNERS,
  cornerTowards,
  FLOAT_WIDTH,
  getStageFloat,
  setStageFloat,
  useStageFloat,
  type Corner,
} from './stageFloat'
import { bringStageIn, canMoveOut, holdStage, keepStageIn, moveStageOut } from './stageOut'

/** Moved less than this, a press is a click. */
const DRAG_PX = 5
const STEP = 32

type Props = {
  /** Its name for screen readers. */
  label: string
  className?: string
  /** Before the title, while large. */
  mark: ReactNode
  title: ReactNode
  /** The picture says it itself: no mark or title while large (ADR 0179). */
  untitled?: boolean
  /** The player has a full-screen button of its own. */
  ownFullScreen?: boolean
  /** The sound's controls, short in the small window. */
  sound?: (short: boolean) => ReactNode
  /** What only fits while large. */
  extra?: ReactNode
  closeLabel: string
  onClose: () => void
  resizeLabel: string
  box?: RefObject<HTMLElement | null>
  /** Never outside the app (ADR 0166). */
  stays?: boolean
  children: ReactNode
}

/**
 * What the call's screen, camera, video and whiteboard share: a header over
 * the picture, in the page's place for it (ADR 0103). Large on the call's own
 * page; elsewhere a small window in a corner (ADR 0163), or one outside the
 * app when the user moved it there (ADR 0166).
 */
export function StageFrame(props: Props) {
  const slot = useStreamSlot()
  const place = useStagePlace()
  const { stays } = props
  useStageShare(slot)
  useEffect(() => holdStage(stays), [stays])
  useEffect(() => {
    if (stays && place === 'outside') keepStageIn()
  }, [stays, place])
  if (!slot) return null
  const View = { large: Large, small: Small, outside: Outside }[place]
  return createPortal(<View {...props} slot={slot} />, slot)
}

function OutButton({ stays }: Pick<Props, 'stays'>) {
  const { t } = useTranslation()
  if (stays || !canMoveOut()) return null
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={t('voice.moveOut')}
      title={t('voice.moveOut')}
      onClick={() => void moveStageOut()}
    >
      <Icon name="popOut" />
    </button>
  )
}

function CloseButton({ closeLabel, onClose }: Pick<Props, 'closeLabel' | 'onClose'>) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={closeLabel}
      title={closeLabel}
      onClick={onClose}
    >
      <Icon name="close" />
    </button>
  )
}

const onFullScreen = (l: () => void) => {
  document.addEventListener('fullscreenchange', l)
  return () => document.removeEventListener('fullscreenchange', l)
}

function Large({ slot, ...p }: Props & { slot: HTMLElement }) {
  const { t } = useTranslation()
  const own = useRef<HTMLElement>(null)
  const box = p.box ?? own
  // Closing full screen goes back to the page; what is on goes on (ADR 0179).
  const full = useSyncExternalStore(
    onFullScreen,
    () => !!document.fullscreenElement && document.fullscreenElement === box.current,
  )
  return (
    <section className={`stream-view large ${p.className ?? ''}`} aria-label={p.label} ref={box}>
      <header className="stream-view-header">
        {!p.untitled && p.mark}
        {!p.untitled && <strong>{p.title}</strong>}
        {p.sound?.(false)}
        {!full && !p.ownFullScreen && (
          <button
            type="button"
            className="icon-button"
            aria-label={t('voice.fullScreen')}
            title={t('voice.fullScreen')}
            onClick={() => void box.current?.requestFullscreen?.().catch(() => {})}
          >
            <Icon name="fullscreen" />
          </button>
        )}
        {!full && <OutButton stays={p.stays} />}
        {p.extra}
        {full ? (
          <CloseButton
            closeLabel={t('voice.leaveFullScreen')}
            onClose={() => void document.exitFullscreen().catch(() => {})}
          />
        ) : (
          <CloseButton {...p} />
        )}
      </header>
      {p.children}
      {/* Drag to share the column between the stage and the chat. */}
      <div
        className="stream-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={p.resizeLabel}
        title={t('voice.dragToResize')}
        onPointerDown={(e) => resizeStage(slot, e)}
      />
    </section>
  )
}

function Small({
  slot,
  box,
  label,
  className,
  title,
  sound,
  closeLabel,
  onClose,
  stays,
  children,
}: Props & { slot: HTMLElement }) {
  const { t } = useTranslation()
  const call = useCall()
  const { corner, width } = useStageFloat()
  // A drag ends with a click on the handle: not one of its own.
  const dragged = useRef(false)
  const left = corner.endsWith('left')

  return (
    <section className={`stream-view small ${className ?? ''}`} aria-label={label} ref={box}>
      <header
        className="stream-view-header"
        onPointerDown={(e) => {
          dragged.current = false
          const button = (e.target as Element).closest('button')
          if (e.button !== 0 || (button && !button.classList.contains('stage-move'))) return
          dragToCorner(slot, e, dragged)
        }}
      >
        <button
          type="button"
          className="icon-button stage-move"
          aria-label={t('voice.moveTheWindow')}
          title={t('voice.moveTheWindow')}
          onClick={() => {
            if (dragged.current) return
            setStageFloat({ corner: CORNERS[(CORNERS.indexOf(corner) + 1) % CORNERS.length] })
          }}
          onKeyDown={(e) => {
            const to = cornerTowards(corner, e.key)
            if (!to) return
            e.preventDefault()
            setStageFloat({ corner: to })
          }}
        >
          <Icon name="grip" />
        </button>
        <strong title={label}>{title}</strong>
        {sound?.(true)}
        {call && (
          <button
            type="button"
            className="icon-button"
            aria-label={t('voice.showOnCallPage')}
            title={t('voice.showOnCallPage')}
            onClick={() => navigate(callPage(call))}
          >
            <Icon name="enlarge" />
          </button>
        )}
        <OutButton stays={stays} />
        <CloseButton closeLabel={closeLabel} onClose={onClose} />
      </header>
      {children}
      {/* At the corner that points into the page. */}
      <div
        className="stage-size"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('voice.windowSize')}
        aria-valuemin={FLOAT_WIDTH.least}
        aria-valuemax={FLOAT_WIDTH.most}
        aria-valuenow={width}
        title={t('voice.dragToResize')}
        tabIndex={0}
        onPointerDown={(e) => dragWidth(slot, e, left ? 1 : -1)}
        onDoubleClick={() => setStageFloat({ width: FLOAT_WIDTH.usual })}
        onKeyDown={(e) => {
          const wider = left ? 'ArrowRight' : 'ArrowLeft'
          const to = {
            ArrowLeft: width + (wider === 'ArrowLeft' ? STEP : -STEP),
            ArrowRight: width + (wider === 'ArrowRight' ? STEP : -STEP),
            Home: FLOAT_WIDTH.least,
            End: FLOAT_WIDTH.most,
            Enter: FLOAT_WIDTH.usual,
          }[e.key]
          if (to === undefined) return
          e.preventDefault()
          setStageFloat({ width: to })
        }}
      />
    </section>
  )
}

/**
 * In its own window over other programs: the picture alone. The controls lie
 * over it while the pointer is there or the keyboard is on them.
 */
function Outside({ box, label, className, title, sound, closeLabel, onClose, children }: Props) {
  const { t } = useTranslation()
  const { muted, deafened } = useControls()
  return (
    <section className={`stream-view outside ${className ?? ''}`} aria-label={label} ref={box}>
      {children}
      <header
        className="stream-view-header"
        onPointerDown={(e) => {
          const button = (e.target as Element).closest('button')
          if (e.button !== 0 || (button && !button.classList.contains('stage-move'))) return
          // The browser's window has a bar of its own to move it by.
          if (isDesktop) dragStageWindow()
        }}
      >
        {isDesktop && (
          <button
            type="button"
            className="icon-button stage-move"
            aria-label={t('voice.moveOutside')}
            title={t('voice.moveOutside')}
            onKeyDown={(e) => {
              const by = {
                ArrowLeft: [-STEP, 0],
                ArrowRight: [STEP, 0],
                ArrowUp: [0, -STEP],
                ArrowDown: [0, STEP],
              }[e.key]
              if (!by) return
              e.preventDefault()
              shiftStageWindow(by[0], by[1], e.shiftKey)
            }}
          >
            <Icon name="grip" />
          </button>
        )}
        <strong title={label}>{title}</strong>
        {sound?.(true)}
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.bringBack')}
          title={t('voice.bringBack')}
          onClick={() => bringStageIn(true)}
        >
          <Icon name="popIn" />
        </button>
        <CloseButton closeLabel={closeLabel} onClose={onClose} />
      </header>
      <div className="stage-call">
        <button
          type="button"
          className={muted ? 'icon-button off' : 'icon-button'}
          aria-pressed={muted}
          aria-label={t('layout.mute')}
          title={muted ? t('layout.unmute') : t('layout.mute')}
          onClick={toggleMute}
        >
          <Icon name={muted ? 'micOff' : 'mic'} />
        </button>
        <button
          type="button"
          className={deafened ? 'icon-button off' : 'icon-button'}
          aria-pressed={deafened}
          aria-label={t('layout.deafen')}
          title={deafened ? t('layout.undeafen') : t('layout.deafenHearNothing')}
          onClick={toggleDeafen}
        >
          <Icon name={deafened ? 'headphonesOff' : 'headphones'} />
        </button>
      </div>
    </section>
  )
}

/** Follows a press until it ends; `done(false)` when the system took it away. */
function follow(
  e: PointerEvent<HTMLElement>,
  move: (m: globalThis.PointerEvent) => void,
  done: (dropped: boolean) => void,
) {
  const { pointerId } = e
  const mine = (f: (m: globalThis.PointerEvent) => void) => (m: globalThis.PointerEvent) => {
    if (m.pointerId === pointerId) f(m)
  }
  const onMove = mine(move)
  const end = (dropped: boolean) =>
    mine(() => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      done(dropped)
    })
  const onUp = end(true)
  const onCancel = end(false)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

/** The window goes with the pointer, then to the corner nearest to its middle. */
function dragToCorner(
  slot: HTMLElement,
  e: PointerEvent<HTMLElement>,
  dragged: RefObject<boolean>,
) {
  const page = (slot.closest('.main') ?? slot.parentElement)?.getBoundingClientRect()
  if (!page) return
  const start = slot.getBoundingClientRect()
  const bar = e.currentTarget
  const from = { x: e.clientX, y: e.clientY }
  let by: { x: number; y: number } | undefined
  follow(
    e,
    (m) => {
      const x = m.clientX - from.x
      const y = m.clientY - from.y
      if (!by && Math.hypot(x, y) < DRAG_PX) return
      if (!by) {
        dragged.current = true
        // Only now: a captured press would take the handle's click away.
        bar.setPointerCapture?.(e.pointerId)
        slot.dataset.dragging = 'true'
      }
      by = { x, y }
      slot.style.translate = `${x}px ${y}px`
    },
    (dropped) => {
      delete slot.dataset.dragging
      slot.style.translate = ''
      if (!by || !dropped) return
      const x = start.left + start.width / 2 + by.x
      const y = start.top + start.height / 2 + by.y
      const v = y < page.top + page.height / 2 ? 'top' : 'bottom'
      const h = x < page.left + page.width / 2 ? 'left' : 'right'
      setStageFloat({ corner: `${v}-${h}` as Corner })
    },
  )
}

/** Its inner corner dragged: `direction` 1 when wider is to the right. */
function dragWidth(slot: HTMLElement, e: PointerEvent<HTMLElement>, direction: 1 | -1) {
  if (e.button !== 0) return
  const from = e.clientX
  const start = slot.getBoundingClientRect().width
  const before = getStageFloat().width
  let moved = false
  e.currentTarget.setPointerCapture?.(e.pointerId)
  slot.dataset.dragging = 'true'
  follow(
    e,
    (m) => {
      moved = true
      setStageFloat({ width: start + (m.clientX - from) * direction }, false)
    },
    (dropped) => {
      delete slot.dataset.dragging
      if (moved) setStageFloat({ width: dropped ? getStageFloat().width : before })
    },
  )
}
