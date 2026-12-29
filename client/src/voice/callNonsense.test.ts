// SPDX-License-Identifier: AGPL-3.0-only
// What a changed or broken app may send in a call (ADR 0185): nothing of it
// throws, and nothing of it is taken for a board, a video or a line.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { attachBoard, getBoard, receiveBoard, resetBoardForTests } from '../board/board'
import { attachSoundboard, receiveSound, resetSoundboardForTests } from '../soundboard/soundboard'
import { attachWatch, getWatch, receiveWatch, resetWatchForTests } from '../watch/watchTogether'
import { attachClipNotice, receiveClipNotice } from './clips'
import { attachInk, linesOn, receiveInk, resetInkForTests } from './streamInk'

const VALUES = [
  null,
  '',
  'x',
  7,
  -1,
  1e300,
  true,
  [],
  [null],
  [{}],
  {},
  { x: {} },
  'a'.repeat(5000),
]
const KINDS = 'open line erase clear close state here ask session end saved heard undo may x'.split(
  ' ',
)
const NAMES =
  'id by on pen board strokes ids points color size done digest startedAt name host session source playing position draw'.split(
    ' ',
  )

const messages: unknown[] = [null, 7, 'x', [], {}, { v: 1 }, { v: 2, t: 'open' }]
for (const t of KINDS)
  for (const v of VALUES) {
    messages.push({ v: 1, t, ...Object.fromEntries(NAMES.map((n) => [n, v])) })
    messages.push({ v: 1, t, board: { id: 'b', by: 'eve', name: v, startedAt: v }, strokes: v })
    messages.push({ v: 1, t, id: 'l', on: 'me', pen: 0, points: v, done: v })
    messages.push({ v: 1, t, session: { id: 's', host: 'eve', hostName: v, source: v } })
  }
const bytes = [
  ...messages.map((m) => new TextEncoder().encode(JSON.stringify(m))),
  new Uint8Array(),
  new Uint8Array([0xff, 0xfe, 0]),
  new TextEncoder().encode('{"v":1,"t":'),
]

const send = async () => {}
beforeEach(() => {
  attachBoard({
    selfId: 'me',
    selfName: () => 'Me',
    others: () => ['eve'],
    nameOf: () => 'Eve',
    send,
  })
  attachWatch({ selfId: 'me', selfName: () => 'Me', send })
  attachClipNotice({ others: () => ['eve'], send })
  attachInk({ selfId: 'me', nameOf: () => 'Eve', send })
  attachSoundboard({ communityId: 'c', selfId: 'me', send }, false)
})
afterEach(() => {
  resetBoardForTests()
  resetWatchForTests()
  resetInkForTests()
  resetSoundboardForTests()
})

describe('nonsense in a call', () => {
  it('is dropped by each of its receivers', async () => {
    for (const data of bytes) {
      receiveBoard(data, 'eve')
      receiveWatch(data, 'eve')
      receiveClipNotice(data, 'eve')
      receiveInk(data, 'eve')
      await receiveSound(data, 'eve')
    }
    expect(getBoard().board).toBeNull()
    expect(getWatch().session).toBeNull()
    expect(linesOn('me')).toHaveLength(0)
  })
})
