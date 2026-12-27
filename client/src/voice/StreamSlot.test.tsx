// SPDX-License-Identifier: AGPL-3.0-only
// The stage's place: large on the call's own page (ADR 0103), a small window
// in a corner everywhere else (ADR 0163).
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from './call'
import { useStageFloating, useStreamSlot } from './screenShare'
import { SmallStage } from './SmallStage'
import { cornerTowards, getStageFloat, resetStageFloat, setStageFloat } from './stageFloat'
import { StageFrame } from './StageFrame'
import { StreamSlot } from './StreamSlot'

const call = vi.hoisted(() => ({ now: null as unknown }))
vi.mock('./call', async (original) => ({
  ...(await original<typeof import('./call')>()),
  useCall: () => call.now as Call | null,
}))
const went = vi.hoisted(() => vi.fn())
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate: went,
}))

const inRoom = { kind: 'channel', communityId: 'co', channel: { id: 'room' } }
const slotNow = () => renderHook(() => useStreamSlot()).result.current
const floatingNow = () => renderHook(() => useStageFloating()).result.current

beforeEach(() => {
  localStorage.clear()
  resetStageFloat()
  went.mockClear()
  call.now = inRoom
})
afterEach(() => {
  call.now = null
})

describe('where a watched screen shows', () => {
  it("large under the header of the call's page, small on the others", () => {
    const main = render(<SmallStage />)
    const small = main.container.querySelector('.stage-float')
    expect(slotNow()).toBe(small)
    expect(floatingNow()).toBe(true)

    const other = render(<StreamSlot place="general" />)
    expect(slotNow()).toBe(small)
    other.unmount()

    const room = render(<StreamSlot place="room" />)
    expect(slotNow()).toBe(room.container.querySelector('.stream-slot'))
    expect(floatingNow()).toBe(false)
    room.unmount()
    expect(slotNow()).toBe(small)
    main.unmount()
    expect(slotNow()).toBeNull()
  })

  it('the small window is carried over to a new layout, not made again', () => {
    const { rerender, container } = render(<SmallStage key="home" />)
    const small = slotNow()
    rerender(<SmallStage key="community" />)
    expect(slotNow()).toBe(small)
    expect(container.contains(small)).toBe(true)
  })

  it("a conversation's call has its page too", () => {
    call.now = { kind: 'conversation', conversationId: 'dm', name: 'Ayşe' }
    const page = render(<StreamSlot place="dm" />)
    expect(slotNow()).toBe(page.container.querySelector('.stream-slot'))
  })
})

describe('the small window', () => {
  const close = vi.fn()
  const show = () =>
    render(
      <>
        <SmallStage />
        <StageFrame
          label="Can's screen"
          mark="LIVE"
          title="Can's screen"
          sound={(short) => <i>{short ? 'short sound' : 'whole sound'}</i>}
          extra={<button>End</button>}
          closeLabel="Stop watching"
          onClose={close}
          resizeLabel="Resize"
        >
          <p>picture</p>
        </StageFrame>
      </>,
    )
  const box = () => screen.getByRole('region', { name: "Can's screen" }).parentElement!

  it("has what fits, and leads to the call's page", () => {
    show()
    expect(screen.getByText('short sound')).toBeInTheDocument()
    expect(screen.queryByText('End')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Show large/ }))
    expect(went).toHaveBeenCalledWith('/c/co/room')
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }))
    expect(close).toHaveBeenCalled()
  })

  it('moves by click and arrows, and keeps its corner', () => {
    show()
    const handle = screen.getByRole('button', { name: /^Move the window/ })
    expect(box()).toHaveAttribute('data-corner', 'bottom-right')
    fireEvent.click(handle)
    expect(box()).toHaveAttribute('data-corner', 'bottom-left')
    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(box()).toHaveAttribute('data-corner', 'top-left')
    act(() => resetStageFloat())
    expect(getStageFloat().corner).toBe('top-left')
  })

  it('dragged, goes to the nearest corner; a small shake is a click', () => {
    show()
    const page = box().parentElement!
    page.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800)
    box().getBoundingClientRect = () => new DOMRect(660, 500, 320, 216)
    const handle = screen.getByRole('button', { name: /^Move the window/ })
    const press = { button: 0, pointerId: 1, clientX: 670, clientY: 510 }
    fireEvent.pointerDown(handle, press)
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100, clientY: 90 })
    fireEvent.pointerUp(window, { pointerId: 1 })
    fireEvent.click(handle)
    expect(box()).toHaveAttribute('data-corner', 'top-left')
    expect(box().style.translate).toBe('')

    fireEvent.pointerDown(handle, press)
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 672, clientY: 511 })
    fireEvent.pointerUp(window, { pointerId: 1 })
    fireEvent.click(handle)
    expect(box()).toHaveAttribute('data-corner', 'top-right')
  })

  it('grows towards the page, within limits', () => {
    show()
    const edge = screen.getByRole('separator', { name: 'Window size' })
    fireEvent.keyDown(edge, { key: 'ArrowLeft' })
    expect(box().style.width).toBe('352px')
    act(() => setStageFloat({ corner: 'top-left' }))
    fireEvent.keyDown(edge, { key: 'ArrowLeft' })
    expect(box().style.width).toBe('320px')
    fireEvent.keyDown(edge, { key: 'End' })
    expect(edge).toHaveAttribute('aria-valuenow', '720')
    fireEvent.doubleClick(edge)
    expect(box().style.width).toBe('320px')
  })
})

it('a broken note on the device gives the usual place', () => {
  localStorage.setItem('nosilence.stage-float', '{"corner":"middle","width":"wide"}')
  expect(getStageFloat()).toEqual({ corner: 'bottom-right', width: 320 })
  expect(cornerTowards('bottom-right', 'Tab')).toBeUndefined()
})
