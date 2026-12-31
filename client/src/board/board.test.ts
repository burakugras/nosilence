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
  HERE_MS,
  isFull,
  MAX_POINTS,
  MAX_STROKES,
  mayEnd,
  mayIEnd,
  openBoard,
  receiveBoard,
  resetBoardForTests,
  SETTLED_MS,
  someoneJoinedBoard,
  someoneLeftBoard,
  strokesAt,
  undo,
} from './board'
import { finishedLayer, pictureName } from './draw'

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
    nameOf: (id) => ({ zed: 'Zed', eve: 'Eve' })[id] ?? '',
    send: (data, to) => {
      const message = JSON.parse(new TextDecoder().decode(data))
      sent.push(to ? { ...message, to } : message)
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

  it('one that is in use is not replaced; someone just back takes the others’ (ADR 0204)', () => {
    others = ['zed', 'eve']
    const open = (board: object, t = 'open') =>
      encode({ v: 1, t, board: { name: 'Zed', startedAt: 0, ...board }, strokes: [] })
    receiveBoard(open({ id: 'b1', by: 'zed', startedAt: 5 }), 'zed')
    vi.advanceTimersByTime(SETTLED_MS + 1)
    receiveBoard(open({ id: 'b2', by: 'eve' }), 'eve')
    receiveBoard(open({ id: 'b2', by: 'eve' }, 'state'), 'eve')
    expect(getBoard().board!.id).toBe('b1')
    // Eve was not named Zed.
    others = ['eve']
    someoneJoinedBoard('eve')
    receiveBoard(open({ id: 'b2', by: 'eve', startedAt: 9 }), 'eve')
    expect(getBoard().board).toMatchObject({ id: 'b2', name: 'Eve' })
  })

  it('takes lines until it is full, and no more after (ADR 0204)', () => {
    openBoard()
    const board = getBoard().board!.id
    const line = (id: string) =>
      receiveBoard(
        encode({ v: 1, t: 'line', board, id, color: 0, size: 'thin', points: [1, 1], done: true }),
        'zed',
      )
    line('x'.repeat(65))
    expect(getStrokes()).toHaveLength(0)
    for (let i = 0; i < MAX_STROKES + 5; i++) line(`l${i}`)
    expect(getStrokes()).toHaveLength(MAX_STROKES)
    expect(isFull()).toBe(true)
    expect(beginStroke(0, 'thin', 1, 1)).toBeNull()
    eraseStrokes(['l0'])
    expect(beginStroke(0, 'thin', 1, 1)).not.toBeNull()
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

describe('who may clear or end the board (ADR 0135)', () => {
  let moderators = new Set<string>()
  let afterRefresh = new Set<string>()
  const refreshRoles = vi.fn(async () => {
    moderators = afterRefresh
  })
  const attach = () =>
    attachBoard({
      selfId: 'me',
      selfName: () => 'Me',
      others: () => others,
      nameOf: () => '',
      isModerator: (id) => moderators.has(id),
      refreshRoles,
      send: (data) => {
        sent.push(JSON.parse(new TextDecoder().decode(data)))
        return Promise.resolve()
      },
    })
  const board = { id: 'b1', by: 'zed', name: 'Zed', startedAt: 1 }
  const zedOpens = () => receiveBoard(encode({ v: 1, t: 'open', board }), 'zed')
  const line = (id: string) => ({
    v: 1,
    t: 'line',
    board: 'b1',
    id,
    color: 0,
    size: 'thin',
    points: [1, 1, 2, 2],
    done: true,
  })

  beforeEach(() => {
    moderators = new Set()
    afterRefresh = new Set()
    refreshRoles.mockClear()
    others = ['zed', 'amy', 'mod']
    attach()
  })

  it('only the opener, a moderator or the owner; not the others', async () => {
    zedOpens()
    expect(mayIEnd()).toBe(false)
    expect(mayEnd('zed')).toBe(true)
    expect(mayEnd('amy')).toBe(false)

    beginStroke(0, 'thin', 5, 5)
    clearBoard()
    endBoard()
    expect(sent.filter((m) => m.t === 'clear' || m.t === 'close')).toEqual([])
    expect(getBoard().board).not.toBeNull()
    expect(getStrokes()).toHaveLength(1)

    // Someone else's app sending a clear or an end anyway: nothing happens.
    receiveBoard(encode({ v: 1, t: 'clear', board: 'b1' }), 'amy')
    receiveBoard(encode({ v: 1, t: 'close', board: 'b1' }), 'amy')
    await vi.advanceTimersByTimeAsync(10)
    expect(refreshRoles).toHaveBeenCalled()
    expect(getStrokes()).toHaveLength(1)
    expect(getBoard().board?.id).toBe('b1')

    // The opener clears it.
    receiveBoard(encode({ v: 1, t: 'clear', board: 'b1' }), 'zed')
    expect(getStrokes()).toEqual([])
  })

  it('a moderator ends it, also one made a moderator just now', async () => {
    moderators = new Set(['me'])
    zedOpens()
    expect(mayIEnd()).toBe(true)

    receiveBoard(encode(line('l1')), 'zed')
    afterRefresh = new Set(['mod'])
    receiveBoard(encode({ v: 1, t: 'clear', board: 'b1' }), 'mod')
    expect(getStrokes()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(getStrokes()).toEqual([])

    receiveBoard(encode({ v: 1, t: 'close', board: 'b1' }), 'mod')
    expect(getBoard().board).toBeNull()
  })

  it('once the opener has left, anyone may', () => {
    zedOpens()
    const before = getBoard().version
    others = ['amy']
    someoneLeftBoard('zed')
    expect(getBoard().version).toBeGreaterThan(before)
    expect(mayIEnd()).toBe(true)
    receiveBoard(encode({ v: 1, t: 'close', board: 'b1' }), 'amy')
    expect(getBoard().board).toBeNull()
  })

  it('the user who opened it may; the opener is whoever sent the opening', () => {
    openBoard()
    expect(mayIEnd()).toBe(true)
    resetBoardForTests()
    attach()

    // An opening claiming to be someone else's is not taken.
    receiveBoard(encode({ v: 1, t: 'open', board }), 'amy')
    expect(getBoard().board).toBeNull()
    zedOpens()
    // A later copy cannot change who opened it.
    receiveBoard(encode({ v: 1, t: 'state', board: { ...board, by: 'amy' }, strokes: [] }), 'amy')
    expect(getBoard().board?.by).toBe('zed')
  })
})

describe('the picture (ADR 0135)', () => {
  it('is named for the local day and time', () => {
    expect(pictureName('Whiteboard', new Date(2026, 11, 24, 9, 5))).toBe(
      'Whiteboard 2026-12-24 09.05.png',
    )
  })
})

describe('a lost message (ADR 0169)', () => {
  const board = { id: 'b1', by: 'zed', name: 'Zed', startedAt: 1 }
  const here = (change = {}) => ({
    v: 1,
    t: 'here',
    board: 'b1',
    startedAt: 1,
    digest: 0,
    ...change,
  })
  const stroke = (id: string, points = [1, 2, 3, 4]) => ({
    id,
    by: 'zed',
    color: 1,
    size: 'thin',
    points,
    done: true,
  })
  const from = (m: unknown, who = 'zed') => receiveBoard(encode(m), who)
  const ofType = (t: string) => sent.filter((m) => m.t === t)

  it('who has the board says so, unless someone just said the same or nobody is there', () => {
    openBoard()
    const mine = getBoard().board!
    vi.advanceTimersByTime(HERE_MS)
    expect(ofType('here')).toEqual([here({ board: mine.id, startedAt: mine.startedAt })])
    vi.advanceTimersByTime(HERE_MS - 1000)
    from(here({ board: mine.id, startedAt: mine.startedAt }))
    vi.advanceTimersByTime(1000)
    expect(ofType('here')).toHaveLength(1)
    others = []
    vi.advanceTimersByTime(HERE_MS * 3)
    expect(ofType('here')).toHaveLength(1)
  })

  it('a lost opening: a line or the next word of it asks for the board', () => {
    from({ v: 1, t: 'line', board: 'b1', id: 's1', color: 1, size: 'thin', points: [1, 2] })
    expect(sent).toEqual([{ v: 1, t: 'ask', board: 'b1', to: 'zed' }])
    vi.advanceTimersByTime(2000)
    from(here())
    expect(ofType('ask')).toHaveLength(2)
    from({ v: 1, t: 'state', board, strokes: [stroke('s1')] })
    expect(getBoard()).toMatchObject({ board: { id: 'b1' }, open: true })
    expect(getStrokes().map((s) => s.id)).toEqual(['s1'])
  })

  it('answers with the finished lines, to the one who asks, once a second', () => {
    openBoard()
    const id = beginStroke(0, 'thin', 0, 0)!
    endStroke(id)
    beginStroke(0, 'thin', 9, 9)
    const question = { v: 1, t: 'ask', board: getBoard().board!.id }
    from(question)
    from(question)
    expect(ofType('state')).toEqual([
      expect.objectContaining({ to: 'zed', strokes: [expect.objectContaining({ id })] }),
    ])
  })

  it('a lost piece: the whole line takes its place, and late pieces add nothing', () => {
    from({ v: 1, t: 'open', board })
    const line = { v: 1, t: 'line', board: 'b1', id: 's1', color: 1, size: 'thin' }
    from({ ...line, points: [3, 4], done: true })
    from(here({ digest: 7 }))
    expect(ofType('ask')).toHaveLength(1)
    from({ v: 1, t: 'state', board, strokes: [stroke('s1')] })
    from({ ...line, points: [3, 4], done: true })
    expect(getStrokes()).toEqual([expect.objectContaining({ id: 's1', points: [1, 2, 3, 4] })])
  })

  it('asks about the same difference three times at most', () => {
    from({ v: 1, t: 'open', board })
    for (let i = 0; i < 6; i++) {
      from(here({ digest: 7 }))
      vi.advanceTimersByTime(2000)
    }
    expect(ofType('ask')).toHaveLength(3)
  })

  it('what was erased does not come back, and the other learns it', () => {
    from({ v: 1, t: 'open', board })
    from({ v: 1, t: 'state', board, strokes: [stroke('s1'), stroke('s2')] })
    eraseStrokes(['s1'])
    sent.length = 0
    from({ v: 1, t: 'state', board, strokes: [stroke('s1'), stroke('s2')] })
    expect(getStrokes().map((s) => s.id)).toEqual(['s2'])
    expect(sent).toEqual([{ v: 1, t: 'erase', board: 'b1', ids: ['s1'], to: 'zed' }])
  })

  it('an ended board does not come back; who ended it says so again', () => {
    openBoard()
    const { id, startedAt } = getBoard().board!
    endBoard()
    sent.length = 0
    from(here({ board: id, startedAt }))
    expect(sent).toEqual([{ v: 1, t: 'close', board: id, to: 'zed' }])
    from({ v: 1, t: 'open', board })
    from({ v: 1, t: 'close', board: 'b1' })
    sent.length = 0
    from(here())
    from({ v: 1, t: 'state', board, strokes: [stroke('s1')] })
    expect(sent).toEqual([])
    expect(getBoard().board).toBeNull()
  })
})

describe('the finished lines (ADR 0204)', () => {
  it('are drawn once; again only when one goes, or the look changes', () => {
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true })
    const get = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    const line = (id: string, done = true) =>
      ({ id, by: 'a', color: 0, size: 'thin', points: [1, 1, 5, 5], done }) as const
    const [a, b, c] = [line('a'), line('b'), line('c', false)].map((l) => ({
      ...l,
      points: [...l.points],
    }))
    const layer = finishedLayer()
    const at = (lines: (typeof a)[], w = 160, ink = 'red') => layer.update(lines, w, 90, [ink])
    expect(at([a, c])).toBe(1)
    expect(at([a, c])).toBe(0)
    expect(at([a, b, c])).toBe(1)
    expect(at([b, c])).toBe(1)
    expect(at([b, c], 320)).toBe(1)
    expect(at([b, c], 320, 'blue')).toBe(1)
    expect(at([], 320, 'blue')).toBe(0)
    get.mockRestore()
  })
})
