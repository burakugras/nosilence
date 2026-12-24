// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachBoard,
  beginStroke,
  clearBoard,
  distanceToSegment,
  endBoard,
  endStroke,
  eraseStrokes,
  extendStroke,
  getBoard,
  getStrokes,
  MAX_POINTS,
  openBoard,
  receiveBoard,
  resetBoardForTests,
  someoneJoinedBoard,
  strokesAt,
  undo,
} from './board'

const sent: Record<string, unknown>[] = []
const encode = (m: unknown) => new TextEncoder().encode(JSON.stringify(m))
let others = ['zed']

beforeEach(() => {
  vi.useFakeTimers()
  sent.length = 0
  others = ['zed']
  attachBoard({
    selfId: 'me',
    selfName: () => 'Me',
    others: () => others,
    nameOf: (id) => (id === 'zed' ? 'Zed' : ''),
    send: (data) => {
      sent.push(JSON.parse(new TextDecoder().decode(data)))
      return Promise.resolve()
    },
  })
})
afterEach(() => {
  resetBoardForTests()
  vi.useRealTimers()
})

describe('the call whiteboard (ADR 0133)', () => {
  it('opens for the call; a line goes out in pieces as it is drawn', () => {
    expect(openBoard()).toBe(true)
    const board = getBoard().board!
    expect(sent[0]).toMatchObject({ t: 'open', board: { by: 'me', name: 'Me' } })

    const id = beginStroke(2, 'thick', 100, 100)!
    extendStroke(id, 200, 200)
    vi.advanceTimersByTime(60)
    extendStroke(id, 300, 300)
    endStroke(id)
    const lines = sent.filter((m) => m.t === 'line')
    expect(lines).toEqual([
      expect.objectContaining({ board: board.id, id, points: [100, 100, 200, 200], done: false }),
      expect.objectContaining({ id, points: [300, 300], done: true, color: 2, size: 'thick' }),
    ])
  })

  it("builds the others' lines from their pieces, only from their author", () => {
    receiveBoard(
      encode({ v: 1, t: 'open', board: { id: 'b1', by: 'zed', name: 'Zed', startedAt: 1 } }),
      'zed',
    )
    expect(getBoard()).toMatchObject({ board: { id: 'b1' }, open: true })
    const line = { v: 1, t: 'line', board: 'b1', id: 's1', color: 1, size: 'thin' }
    receiveBoard(encode({ ...line, points: [1, 2], done: false }), 'zed')
    receiveBoard(encode({ ...line, points: [3, 4], done: true }), 'zed')
    // Someone else cannot add to Zed's line, nor send nonsense.
    receiveBoard(encode({ ...line, points: [5, 6], done: true }), 'eve')
    receiveBoard(encode({ ...line, id: 's2', points: [1, 99_999], done: true }), 'zed')
    receiveBoard(encode({ ...line, id: 's3', color: 42, points: [1, 1], done: true }), 'zed')
    expect(getStrokes()).toEqual([
      expect.objectContaining({ id: 's1', by: 'zed', points: [1, 2, 3, 4], done: true }),
    ])
  })

  it('erases, undoes, clears and ends for everyone', () => {
    openBoard()
    const a = beginStroke(0, 'thin', 0, 0)!
    endStroke(a)
    const b = beginStroke(0, 'thin', 5000, 5000)!
    endStroke(b)
    undo()
    expect(getStrokes().map((s) => s.id)).toEqual([a])
    expect(sent.at(-1)).toMatchObject({ t: 'erase', ids: [b] })
    eraseStrokes([a])
    expect(getStrokes()).toEqual([])

    beginStroke(0, 'thin', 1, 1)
    clearBoard()
    expect(getStrokes()).toEqual([])
    expect(sent.at(-1)).toMatchObject({ t: 'clear' })
    endBoard()
    expect(sent.at(-1)).toMatchObject({ t: 'close' })
    expect(getBoard().board).toBeNull()
  })

  it('two opened at once: the earlier stays', () => {
    openBoard()
    const mine = getBoard().board!
    receiveBoard(
      encode({ v: 1, t: 'open', board: { id: 'b2', by: 'zed', name: 'Zed', startedAt: 1 } }),
      'zed',
    )
    expect(getBoard().board!.id).toBe('b2')
    receiveBoard(
      encode({
        v: 1,
        t: 'open',
        board: { id: 'b3', by: 'zed', name: 'Zed', startedAt: mine.startedAt + 10 },
      }),
      'zed',
    )
    expect(getBoard().board!.id).toBe('b2')
  })

  it('a newcomer gets the board from the one here with the smallest id', () => {
    openBoard()
    for (let i = 0; i < 30; i++) {
      const id = beginStroke(0, 'thin', 0, 0)!
      for (let j = 0; j < 200; j++) extendStroke(id, j * 10, j * 10)
      endStroke(id)
    }
    sent.length = 0
    someoneJoinedBoard('new')
    const parts = sent.filter((m) => m.t === 'state') as { strokes: unknown[] }[]
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.reduce((n, p) => n + p.strokes.length, 0)).toBe(30)
    expect(parts.every((p) => JSON.stringify(p).length < 15_000)).toBe(true)

    // Someone with a smaller id is here: they send it, not me.
    sent.length = 0
    others = ['abe']
    someoneJoinedBoard('new')
    expect(sent).toEqual([])
  })

  it('a line stops at its longest; the eraser finds lines near a point', () => {
    openBoard()
    const id = beginStroke(0, 'thin', 0, 0)!
    let n = 1
    while (extendStroke(id, n % 100, 0)) n++
    expect(n).toBe(MAX_POINTS)
    expect(getStrokes()[0].done).toBe(true)
    // Within reach plus half the line's width (15).
    expect(strokesAt(50, 20, 10)).toEqual([id])
    expect(strokesAt(50, 500, 10)).toEqual([])
    expect(distanceToSegment(5, 5, 0, 0, 10, 0)).toBe(5)
  })
})
