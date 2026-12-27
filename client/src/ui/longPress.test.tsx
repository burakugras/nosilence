// SPDX-License-Identifier: AGPL-3.0-only
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useLongPress } from './longPress'

const hold = vi.fn()

function List() {
  const box = useRef<HTMLUListElement>(null)
  useLongPress(box, 'li', useRef(hold))
  return (
    <ul ref={box}>
      <li>
        <span>message</span>
        <textarea aria-label="edit" />
      </li>
    </ul>
  )
}

// jsdom has no PointerEvent of its own with these.
const pointer = (
  type: string,
  target: Element,
  { pointerType = 'touch', ...init }: MouseEventInit & { pointerType?: string },
) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
  Object.assign(e, { isPrimary: true, pointerType })
  act(() => void target.dispatchEvent(e))
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  hold.mockClear()
  render(<List />)
})
afterEach(() => vi.useRealTimers())

it('calls once a finger has stayed, and leaves out the click after it', () => {
  const text = screen.getByText('message')
  pointer('pointerdown', text, { clientX: 5, clientY: 5 })
  wait(300)
  expect(hold).not.toHaveBeenCalled()
  wait(200)
  expect(hold).toHaveBeenCalledExactlyOnceWith(text.closest('li'))
  const end = createEvent.touchEnd(text)
  fireEvent(text, end)
  expect(end.defaultPrevented).toBe(true)
})

it('is a touch when the finger leaves early, and a scroll when it moves', () => {
  const text = screen.getByText('message')
  pointer('pointerdown', text, { clientX: 5, clientY: 5 })
  const end = createEvent.touchEnd(text)
  fireEvent(text, end)
  wait(1000)
  expect(end.defaultPrevented).toBe(false)
  pointer('pointerdown', text, { clientX: 5, clientY: 5 })
  pointer('pointermove', text, { clientX: 5, clientY: 30 })
  wait(1000)
  expect(hold).not.toHaveBeenCalled()
})

it('leaves a mouse and text being written alone', () => {
  pointer('pointerdown', screen.getByText('message'), { pointerType: 'mouse' })
  wait(1000)
  pointer('pointerdown', screen.getByLabelText('edit'), {})
  wait(1000)
  expect(hold).not.toHaveBeenCalled()
})
