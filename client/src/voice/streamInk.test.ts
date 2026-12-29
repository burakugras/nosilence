// SPDX-License-Identifier: AGPL-3.0-only
// Drawing on a stream (ADR 0182).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachInk,
  beginLine,
  endLine,
  extendLine,
  FADE_MS,
  linesOn,
  mayDraw,
  pictureIn,
  receiveInk,
  reportOwnShare,
  resetInkForTests,
  someoneJoinedInk,
  someoneLeftInk,
  STAY_MS,
  strength,
  undoLine,
} from './streamInk'

type Sent = { message: Record<string, unknown>; to?: string }
let sent: Sent[]
const onDrawn = vi.fn()
const from = (who: string, message: object) =>
  receiveInk(new TextEncoder().encode(JSON.stringify({ v: 1, ...message })), who)
const line = (change: object = {}) => ({
  t: 'line',
  on: 'ada',
  id: 'l1',
  pen: 1,
  points: [10, 10, 500, 500],
  done: true,
  ...change,
})

beforeEach(() => {
  vi.useFakeTimers()
  resetInkForTests()
  onDrawn.mockReset()
  sent = []
  attachInk({
    selfId: 'me',
    nameOf: (id) => `the name of ${id}`,
    send: async (data, to) =>
      void sent.push({ message: JSON.parse(new TextDecoder().decode(data)), to }),
    onDrawn,
  })
})
afterEach(() => {
  resetInkForTests()
  vi.useRealTimers()
})

describe('drawing on a stream', () => {
  it('a line goes out in pieces and ends', () => {
    expect(beginLine('ada', 2, 0, 0)).toBe(true)
    extendLine(1000, 0)
    vi.advanceTimersByTime(60)
    extendLine(2000, 0)
    endLine()
    expect(sent.map((s) => [s.message.points, s.message.done])).toEqual([
      [[0, 0, 1000, 0], false],
      [[2000, 0], true],
    ])
    expect(linesOn('ada')[0].points).toEqual([0, 0, 1000, 0, 2000, 0])
  })

  it('a press without moving is one point, sent finished', () => {
    beginLine('ada', 0, 300, 400)
    extendLine(301, 400)
    endLine()
    expect(sent).toHaveLength(1)
    expect(sent[0].message).toMatchObject({ points: [300, 400], done: true })
  })

  it('stays five seconds, fades, and is gone', () => {
    from('bob', line())
    const [l] = linesOn('ada')
    expect(strength(l, l.at + STAY_MS - 1)).toBe(1)
    expect(strength(l, l.at + STAY_MS + FADE_MS / 2)).toBeCloseTo(0.5)
    vi.advanceTimersByTime(STAY_MS + FADE_MS)
    expect(linesOn('ada')).toHaveLength(0)
  })

  it('undo takes the last own line, for everyone, and never someone else’s', () => {
    from('bob', line())
    beginLine('ada', 0, 5, 5)
    undoLine()
    expect(sent.at(-1)!.message.t).toBe('undo')
    expect(linesOn('ada').map((l) => l.by)).toEqual(['bob'])
    undoLine()
    expect(linesOn('ada')).toHaveLength(1)
    from('eve', { t: 'undo', id: 'l1' })
    expect(linesOn('ada')).toHaveLength(1)
    from('bob', { t: 'undo', id: 'l1' })
    expect(linesOn('ada')).toHaveLength(0)
  })

  it('a no from the sharer clears the stream and stops drawing, a yes allows it again', () => {
    from('bob', line())
    from('eve', { t: 'may', draw: false })
    expect(mayDraw('ada')).toBe(true)
    from('ada', { t: 'may', draw: false })
    expect(linesOn('ada')).toHaveLength(0)
    expect(beginLine('ada', 0, 1, 1)).toBe(false)
    from('bob', line({ id: 'l2' }))
    expect(linesOn('ada')).toHaveLength(0)
    from('ada', { t: 'may', draw: true })
    from('bob', line({ id: 'l3' }))
    expect(linesOn('ada')).toHaveLength(1)
  })

  it('the user’s own no: said to all, to who joins, and to who missed it', () => {
    reportOwnShare(true, true)
    from('bob', line({ on: 'me' }))
    expect(linesOn('me')).toHaveLength(1)
    reportOwnShare(true, false)
    expect(linesOn('me')).toHaveLength(0)
    expect(sent.at(-1)).toEqual({ message: { v: 1, t: 'may', draw: false }, to: undefined })
    someoneJoinedInk('cem')
    expect(sent.at(-1)!.to).toBe('cem')
    from('bob', line({ on: 'me', id: 'l2' }))
    expect(sent.at(-1)).toEqual({ message: { v: 1, t: 'may', draw: false }, to: 'bob' })
    expect(linesOn('me')).toHaveLength(0)
  })

  it('tells the sharer of the first drawing, once in a share', () => {
    reportOwnShare(true, true)
    from('bob', line({ on: 'me' }))
    from('cem', line({ on: 'me', id: 'l2' }))
    expect(onDrawn).toHaveBeenCalledTimes(1)
    expect(onDrawn).toHaveBeenCalledWith('the name of bob')
    reportOwnShare(false, true)
    reportOwnShare(true, true)
    from('bob', line({ on: 'me', id: 'l3' }))
    expect(onDrawn).toHaveBeenCalledTimes(2)
  })

  it('drops what is not a line, and more than a hand can draw', () => {
    for (const bad of [
      { points: [1] },
      { points: [1, -1] },
      { points: [1.5, 2] },
      { points: [] },
      { pen: 9 },
      { pen: 'constructor' },
      { id: 4 },
      { points: Array(4000).fill(1) },
    ])
      from('bob', line(bad))
    receiveInk(new TextEncoder().encode('{'), 'bob')
    expect(linesOn('ada')).toHaveLength(0)
    for (let i = 0; i < 200; i++) from('bob', line({ id: `n${i}` }))
    expect(linesOn('ada')).toHaveLength(60)
  })

  it('nobody adds to another’s line; who leaves takes theirs along', () => {
    from('bob', line({ done: false }))
    from('eve', line({ points: [9, 9] }))
    expect(linesOn('ada')[0].points).toHaveLength(4)
    someoneLeftInk('bob')
    expect(linesOn('ada')).toHaveLength(0)
  })

  it('finds the picture inside its box', () => {
    expect(pictureIn({ width: 1000, height: 500 }, { w: 1600, h: 900 })).toEqual({
      left: expect.closeTo(55.56, 1),
      top: 0,
      width: expect.closeTo(888.9, 1),
      height: 500,
    })
    expect(pictureIn({ width: 10, height: 10 }, { w: 0, h: 0 }).width).toBe(10)
  })
})
