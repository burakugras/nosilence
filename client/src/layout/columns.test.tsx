// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ColumnHandle } from './ColumnHandle'
import { setColumn, startColumns } from './columns'

const chosen = (column: string) =>
  document.documentElement.style.getPropertyValue(`--${column}-chosen`)

beforeEach(() => localStorage.clear())
afterEach(() => {
  setColumn('side', undefined)
  setColumn('thread', undefined)
})

function open(column: 'side' | 'thread', width: number) {
  render(
    <aside data-testid="column">
      <ColumnHandle column={column} label="Width" />
    </aside>,
  )
  screen.getByTestId('column').getBoundingClientRect = () => new DOMRect(0, 0, width, 500)
  return screen.getByRole('separator', { name: 'Width' })
}

describe('a column’s edge (ADR 0158)', () => {
  it('is dragged within limits, and kept once let go', () => {
    const edge = open('side', 264)
    fireEvent.pointerDown(edge, { button: 0, clientX: 264 })
    fireEvent.pointerMove(edge, { clientX: 300 })
    expect(chosen('side')).toBe('300px')
    expect(localStorage.getItem('nosilence.column.side')).toBeNull()
    fireEvent.pointerMove(edge, { clientX: 900 })
    fireEvent.pointerUp(edge)
    expect(chosen('side')).toBe('400px')
    expect(localStorage.getItem('nosilence.column.side')).toBe('400')
  })

  it('a click alone changes nothing', () => {
    const edge = open('side', 264)
    fireEvent.pointerDown(edge, { button: 0, clientX: 264 })
    fireEvent.pointerUp(edge)
    expect(chosen('side')).toBe('')
  })

  it('moves with the arrow keys: a thread widens to the left', () => {
    const edge = open('thread', 440)
    fireEvent.keyDown(edge, { key: 'ArrowLeft' })
    expect(chosen('thread')).toBe('456px')
    fireEvent.keyDown(edge, { key: 'Enter' })
    expect(chosen('thread')).toBe('')
  })

  it('comes back at the next start', () => {
    localStorage.setItem('nosilence.column.side', '310')
    localStorage.setItem('nosilence.column.thread', 'broken')
    startColumns()
    expect(chosen('side')).toBe('310px')
    expect(chosen('thread')).toBe('')
  })
})
