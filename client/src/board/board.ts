// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A whiteboard in a call (ADR 0133). Everyone in the call draws on the same
 * board; lines travel as encrypted data messages of the call (like the video
 * played together, ADR 0127), in small pieces while they are drawn.
 *
 * Anyone opens it, draws and erases (whole lines). Clearing it or ending it
 * for everyone is for the one who opened it and, in a community, its owner
 * and moderators; once the opener has left the call, for anyone (ADR 0135).
 * Every device checks who sent a clear or an end (the call's server signs
 * who is who), so a changed app cannot do either for the others.
 * Someone who joins later gets the board from one person already there (the
 * one with the smallest id, so only one sends). Leaving the call forgets it.
 *
 * A message can be lost: whenever someone joins or leaves, the call's key
 * changes, and a device that is a little behind cannot open what was sent
 * with the new one. So who has the board says so every few seconds, with a
 * digest of its lines, and who has another picture asks for it (ADR 0169).
 *
 * Points are kept as whole numbers from 0 to SCALE across and down a 16:9
 * board, so every screen draws the same picture at its own size.
 */
import { useSyncExternalStore } from 'react'
import { onCallChange } from '../voice/call'
import { stopWatching } from '../voice/screenShare'

export const BOARD_TOPIC = 'nosilence.board'
export const SCALE = 10_000
/** A line ends after this many points (a message stays small). */
export const MAX_POINTS = 1000
/** The colours, by index: the theme draws each (ink is the text colour). */
export const COLORS = ['ink', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'] as const
export const SIZES = ['thin', 'thick'] as const
/** A line's width, as a share of the board's width. */
export const WIDTH = { thin: 0.003, thick: 0.009 } as const
/** Who has the board says so this often, unless someone just said the same. */
export const HERE_MS = 4000
/** At most one question (and one answer to a person) in this time. */
const ASK_MS = 1000
/** The same difference is asked about this many times: then it stays. */
const MAX_ASKS = 3
// Bytes of JSON in one message, well under a data message's limit.
const CHUNK = 12_000
/** This many lines and points fill a board: more would make every screen slow. */
export const MAX_STROKES = 3000
export const MAX_NUMBERS = 300_000
/** What was erased is remembered for this many lines. */
const MAX_ERASED = 20_000
/** A board that has been here this long is not replaced by another (ADR 0204). */
export const SETTLED_MS = 15_000
/** Line and board ids are UUIDs; nothing longer is kept. */
const MAX_ID = 64

export type Stroke = {
  id: string
  by: string
  color: number
  size: (typeof SIZES)[number]
  /** x, y, x, y… */
  points: number[]
  done: boolean
  /** When it was finished (this device's clock): its author's name fades after. */
  doneAt?: number
}

export type Board = { id: string; by: string; name: string; startedAt: number }

type Message =
  | { v: 1; t: 'open'; board: Board }
  | {
      v: 1
      t: 'line'
      board: string
      id: string
      color: number
      size: Stroke['size']
      points: number[]
      done: boolean
    }
  | { v: 1; t: 'erase'; board: string; ids: string[] }
  | { v: 1; t: 'clear'; board: string }
  | { v: 1; t: 'close'; board: string }
  | { v: 1; t: 'state'; board: Board; strokes: Stroke[] }
  | { v: 1; t: 'here'; board: string; startedAt: number; digest: number }
  | { v: 1; t: 'ask'; board: string }

type Attached = {
  selfId: string
  selfName: () => string
  /** The others in the call, by id. */
  others: () => string[]
  /** Someone's name in the call. */
  nameOf: (identity: string) => string
  /** The community's owner or a moderator (a conversation's call has none). */
  isModerator?: (identity: string) => boolean
  /** Loads the roles again (someone may have just been made a moderator). */
  refreshRoles?: () => Promise<void>
  /** To everyone in the call, or to one person. */
  send: (data: Uint8Array<ArrayBuffer>, to?: string) => Promise<void>
}

export type BoardState = {
  board: Board | null
  /** The user shows the board (else only the panel's button tells it is there). */
  open: boolean
  /** Changes with every line, piece or erase: the view draws again. */
  version: number
}

const IDLE: BoardState = { board: null, open: false, version: 0 }
let state: BoardState = IDLE
let strokes: Stroke[] = []
let attached: Attached | undefined
const listeners = new Set<() => void>()
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function set(change: Partial<BoardState>) {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}
const changed = () => set({ version: state.version + 1 })

function send(message: Message, to?: string) {
  void attached?.send(encoder.encode(JSON.stringify(message)), to).catch(() => {})
}

// What is gone stays gone: a copy that missed the message brings nothing back.
const erased = new Set<string>()
const ended = new Set<string>()
/** The board this user ended, to say so again to someone who still has it. */
let endedHere: string | undefined

// Since when this board is here (this device's clock).
let since = 0
/** The user came back to a call that went on without them, just now. */
let backAt = -Infinity

function forget(id: string) {
  erased.add(id)
  // The oldest first.
  if (erased.size > MAX_ERASED) erased.delete(erased.values().next().value!)
}

/** Whether the board takes no more lines (or, with 0, points of those there). */
export function isFull(more = 1) {
  if (strokes.length + more > MAX_STROKES) return true
  let numbers = 0
  for (const s of strokes) numbers += s.points.length
  return numbers >= MAX_NUMBERS
}

let hereTimer: number | undefined
let heardSame = -Infinity
let lastAsk = -Infinity
const asks = new Map<string, number>()
const answers = new Map<string, number>()

/** The finished lines as one number, whatever their order. */
function digest() {
  let all = 0
  for (const s of strokes) {
    if (!s.done) continue
    let h = 5381
    for (const c of `${s.id}:${s.points.length}`) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0
    all = (all ^ h) >>> 0
  }
  return all
}

function sayHere() {
  const board = state.board
  if (!board || !attached?.others().length) return
  if (Date.now() - heardSame < HERE_MS) return
  send({ v: 1, t: 'here', board: board.id, startedAt: board.startedAt, digest: digest() })
}

function ask(board: string, from: string) {
  const now = Date.now()
  if (now - lastAsk < ASK_MS) return false
  lastAsk = now
  send({ v: 1, t: 'ask', board }, from)
  return true
}

/**
 * Whether the board here stays over `other`. Of two opened at once, the
 * earlier one; when that was is the opener's own word, so once a board has
 * settled it stays (ADR 0204). Someone just back takes the others' board.
 */
function staysOver(other: Pick<Board, 'id' | 'startedAt'>) {
  const ours = state.board
  if (!ours) return false
  const now = Date.now()
  if (now - backAt < SETTLED_MS) return false
  if (now - since > SETTLED_MS) return true
  return (
    ours.startedAt < other.startedAt || (ours.startedAt === other.startedAt && ours.id < other.id)
  )
}

function reset() {
  strokes = []
  pending.clear()
  // A piece waiting to go out belonged to the board that is gone (ADR 0147).
  window.clearTimeout(flushTimer)
  flushTimer = undefined
  window.clearInterval(hereTimer)
  hereTimer = undefined
  heardSame = lastAsk = backAt = -Infinity
  asks.clear()
  answers.clear()
  erased.clear()
  set({ ...IDLE, version: state.version + 1 })
}

/** The call connects the store to its data messages; returns what detaches it. */
export function attachBoard(a: Attached) {
  attached = a
  return () => {
    if (attached === a) {
      attached = undefined
      ended.clear()
      endedHere = undefined
      reset()
    }
  }
}

/** Opens a board for the call (or shows the one there). */
export function openBoard() {
  if (!attached) return false
  stopWatching()
  if (state.board) {
    set({ open: true })
    return true
  }
  const board = {
    id: crypto.randomUUID(),
    by: attached.selfId,
    name: attached.selfName(),
    startedAt: Date.now(),
  }
  strokes = []
  since = Date.now()
  set({ board, open: true, version: state.version + 1 })
  startHere()
  send({ v: 1, t: 'open', board })
  return true
}

function startHere() {
  window.clearInterval(hereTimer)
  hereTimer = window.setInterval(sayHere, HERE_MS)
}

/** Hides the board on this device only. */
export const hideBoard = () => set({ open: false })

/**
 * Whether `identity` may clear the board or end it for everyone: the one who
 * opened it, the community's owner and moderators, or anyone once the
 * opener has left the call.
 */
export function mayEnd(identity: string) {
  const board = state.board
  if (!attached || !board) return false
  if (identity === board.by || attached.isModerator?.(identity)) return true
  return board.by !== attached.selfId && !attached.others().includes(board.by)
}

/** Ends the board for everyone. */
export function endBoard() {
  if (!state.board || !attached || !mayEnd(attached.selfId)) return
  endedHere = state.board.id
  ended.add(endedHere)
  send({ v: 1, t: 'close', board: endedHere })
  reset()
}

// The user's line being drawn: the points not sent yet, sent every 50 ms.
const pending = new Map<string, number>()
let flushTimer: number | undefined

/** Starts a line at a point; returns its id (none on a full board). */
export function beginStroke(color: number, size: Stroke['size'], x: number, y: number) {
  if (!attached || !state.board || isFull()) return null
  const stroke: Stroke = {
    id: crypto.randomUUID(),
    by: attached.selfId,
    color,
    size,
    points: [x, y],
    done: false,
  }
  strokes.push(stroke)
  pending.set(stroke.id, 0)
  mine.push(stroke.id)
  changed()
  schedule()
  return stroke.id
}

/** Adds a point; false once the line is as long as it may be. */
export function extendStroke(id: string, x: number, y: number) {
  const s = strokes.find((s) => s.id === id)
  if (!s || s.done) return false
  if (s.points.length >= MAX_POINTS * 2 || isFull(0)) {
    endStroke(id)
    return false
  }
  s.points.push(x, y)
  changed()
  schedule()
  return true
}

export function endStroke(id: string) {
  const s = strokes.find((s) => s.id === id)
  if (!s || s.done) return
  s.done = true
  s.doneAt = Date.now()
  flush()
  changed()
}

function schedule() {
  if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 50)
}

function flush() {
  window.clearTimeout(flushTimer)
  flushTimer = undefined
  const board = state.board
  if (!board) return
  for (const [id, sent] of pending) {
    const s = strokes.find((s) => s.id === id)
    if (!s) {
      pending.delete(id)
      continue
    }
    if (sent < s.points.length || s.done) {
      send({
        v: 1,
        t: 'line',
        board: board.id,
        id,
        color: s.color,
        size: s.size,
        points: s.points.slice(sent),
        done: s.done,
      })
      pending.set(id, s.points.length)
    }
    if (s.done) pending.delete(id)
  }
}

// The user's own lines, newest last, for undo.
const mine: string[] = []

/** Takes away lines (the eraser, undo): everyone's copy too. */
export function eraseStrokes(ids: string[]) {
  const gone = new Set(ids)
  const before = strokes.length
  strokes = strokes.filter((s) => !gone.has(s.id))
  if (strokes.length === before || !state.board) return
  ids.forEach((id) => {
    pending.delete(id)
    forget(id)
  })
  send({ v: 1, t: 'erase', board: state.board.id, ids })
  changed()
}

/** Takes away the user's last line still on the board. */
export function undo() {
  while (mine.length) {
    const id = mine.pop()!
    if (strokes.some((s) => s.id === id)) return eraseStrokes([id])
  }
}

/** Empties the board for everyone. */
export function clearBoard() {
  if (!state.board || !attached || !mayEnd(attached.selfId)) return
  strokes.forEach((s) => forget(s.id))
  strokes = []
  pending.clear()
  send({ v: 1, t: 'clear', board: state.board.id })
  changed()
}

/** A message from the call. */
export function receiveBoard(data: Uint8Array, from: string | undefined) {
  if (!from || !attached || from === attached.selfId) return
  let m: Message
  try {
    m = JSON.parse(decoder.decode(data)) as Message
  } catch {
    return
  }
  if (m?.v !== 1) return
  const current = state.board

  if (m.t === 'open' || m.t === 'state') {
    if (!validBoard(m.board) || ended.has(m.board.id)) return
    // Who opened it is who sent the opening (a later copy keeps the first).
    if (m.t === 'open' && m.board.by !== from) return
    // Under the opener's name in this call, not the one the message gives.
    if (current?.id === m.board.id) m.board = current
    else m.board.name = nameOf(m.board.by) || m.board.name.slice(0, 64)
    if (current && current.id !== m.board.id) {
      if (staysOver(m.board)) return
      strokes = []
    }
    const fresh = !current || current.id !== m.board.id
    if (m.t === 'state' && Array.isArray(m.strokes)) {
      const known = new Map(strokes.map((s, i) => [s.id, i]))
      const gone: string[] = []
      for (const s of m.strokes) {
        if (!validStroke(s)) continue
        const i = known.get(s.id)
        if (erased.has(s.id)) gone.push(s.id)
        else if (i === undefined) {
          if (isFull()) continue
          const { id, by, color, size, points } = s
          strokes.push({ id, by, color, size, points, done: s.done === true })
        }
        // Ours missed a piece: the whole line takes its place.
        else if (
          s.done &&
          strokes[i].by !== attached.selfId &&
          s.by === strokes[i].by &&
          s.points.length > strokes[i].points.length
        )
          strokes[i] = { ...strokes[i], points: s.points, done: true }
      }
      // They missed that these were taken away.
      if (gone.length) send({ v: 1, t: 'erase', board: m.board.id, ids: gone }, from)
    }
    set({ board: m.board, version: state.version + 1, ...(fresh ? { open: true } : {}) })
    if (fresh) {
      since = Date.now()
      stopWatching()
      startHere()
    }
    return
  }

  if (m.t === 'here') return heardHere(m, from)
  if (m.t === 'ask') {
    if (!current || m.board !== current.id) return
    const now = Date.now()
    if (now - (answers.get(from) ?? -Infinity) < ASK_MS) return
    answers.set(from, now)
    // A line still being drawn comes from its author, piece by piece.
    return sendState(
      strokes.filter((s) => s.done),
      from,
    )
  }
  // A line on a board nobody told us about: its opening was lost.
  if (m.t === 'line' && !current && typeof m.board === 'string' && !ended.has(m.board))
    return void ask(m.board, from)

  if (!current || m.board !== current.id) return
  if (m.t === 'close' || m.t === 'clear') return allowed(from, current.id, () => apply(m.t))
  if (m.t === 'erase') {
    if (!Array.isArray(m.ids)) return
    const gone = new Set(m.ids.filter(validId))
    gone.forEach(forget)
    strokes = strokes.filter((s) => !gone.has(s.id))
    return changed()
  }
  if (m.t === 'line') {
    if (!validId(m.id) || !validPoints(m.points) || erased.has(m.id)) return
    let s = strokes.find((s) => s.id === m.id)
    // Finished: this piece came with the whole line already.
    if (s && (s.by !== from || s.done)) return
    if (!s) {
      if (!(m.color in COLORS) || !SIZES.includes(m.size) || isFull()) return
      s = { id: m.id, by: from, color: m.color, size: m.size, points: [], done: false }
      strokes.push(s)
    }
    if (s.points.length + m.points.length <= MAX_POINTS * 2 && !isFull(0))
      s.points.push(...m.points)
    if (m.done === true && !s.done) s.doneAt = Date.now()
    s.done = m.done === true
    changed()
  }
}

function apply(t: 'close' | 'clear') {
  if (t === 'close') {
    if (state.board) ended.add(state.board.id)
    return reset()
  }
  strokes.forEach((s) => forget(s.id))
  strokes = []
  changed()
}

/** Someone says which board they have: ask for it if ours is another picture. */
function heardHere(m: Extract<Message, { t: 'here' }>, from: string) {
  if (typeof m.board !== 'string' || typeof m.startedAt !== 'number') return
  if (ended.has(m.board)) {
    if (m.board === endedHere) send({ v: 1, t: 'close', board: m.board }, from)
    return
  }
  const current = state.board
  if (current?.id !== m.board) {
    if (!staysOver({ id: m.board, startedAt: m.startedAt })) ask(m.board, from)
    return
  }
  if (m.digest === digest()) {
    heardSame = Date.now()
    return
  }
  const key = `${from}:${m.digest}`
  const times = asks.get(key) ?? 0
  if (times < MAX_ASKS && ask(m.board, from)) asks.set(key, times + 1)
}

/**
 * Runs `then` if `from` may clear or end the board, asking for the roles
 * again first when they do not seem to (a moderator made just now).
 */
function allowed(from: string, board: string, then: () => void) {
  if (mayEnd(from)) return then()
  void attached
    ?.refreshRoles?.()
    .then(() => {
      if (state.board?.id === board && mayEnd(from)) then()
    })
    .catch(() => {})
}

/** Someone left the call: once the opener has, anyone may end the board. */
export function someoneLeftBoard(identity: string) {
  if (state.board?.by === identity) changed()
}

/** The roles arrived or changed: who may end the board may have too. */
export const rolesChanged = () => {
  if (state.board) changed()
}

/**
 * Someone joined: the one here with the smallest id (not counting them)
 * sends them the board, in pieces that fit a message.
 */
export function someoneJoinedBoard(identity: string) {
  const board = state.board
  if (!attached || !board) return
  const before = attached.others().filter((id) => id !== identity)
  // Nobody else was here: perhaps it is the user who came back.
  if (!before.length) backAt = Date.now()
  const here = [attached.selfId, ...before].sort()
  if (here[0] !== attached.selfId) return
  sendState(strokes)
}

/** The board with these lines, in pieces that fit a message. */
function sendState(lines: Stroke[], to?: string) {
  const board = state.board
  if (!board) return
  let part: Stroke[] = []
  let size = 0
  const out = () => send({ v: 1, t: 'state', board, strokes: part }, to)
  for (const s of lines) {
    const bytes = JSON.stringify(s).length
    if (part.length && size + bytes > CHUNK) {
      out()
      part = []
      size = 0
    }
    part.push(s)
    size += bytes
  }
  out()
}

const validId = (id: unknown): id is string => typeof id === 'string' && id.length <= MAX_ID

function validBoard(b: unknown): b is Board {
  const v = b as Partial<Board> | null
  return (
    !!v &&
    validId(v.id) &&
    validId(v.by) &&
    typeof v.name === 'string' &&
    typeof v.startedAt === 'number'
  )
}

function validPoints(p: unknown): p is number[] {
  return (
    Array.isArray(p) &&
    p.length % 2 === 0 &&
    p.length <= MAX_POINTS * 2 &&
    p.every((n) => Number.isInteger(n) && n >= 0 && n <= SCALE)
  )
}

function validStroke(s: unknown): s is Stroke {
  const v = s as Partial<Stroke> | null
  return (
    !!v &&
    validId(v.id) &&
    validId(v.by) &&
    typeof v.color === 'number' &&
    v.color in COLORS &&
    SIZES.includes(v.size as Stroke['size']) &&
    validPoints(v.points)
  )
}

/** Someone's name in the call, for the tag at their pen. */
export const nameOf = (identity: string) =>
  identity === attached?.selfId ? attached.selfName() : (attached?.nameOf(identity) ?? '')

/** The lines on the board, oldest first (read when drawing). */
export const getStrokes = (): readonly Stroke[] => strokes

/** The lines a point (board units) touches, within `reach`. */
export function strokesAt(x: number, y: number, reach: number): string[] {
  const hit: string[] = []
  for (const s of strokes) {
    const p = s.points
    const r = reach + (WIDTH[s.size] * SCALE) / 2
    for (let i = 0; i < p.length; i += 2) {
      const ax = p[i]
      const ay = p[i + 1]
      const bx = p[i + 2] ?? ax
      const by = p[i + 3] ?? ay
      if (distanceToSegment(x, y, ax, ay, bx, by) <= r) {
        hit.push(s.id)
        break
      }
    }
  }
  return hit
}

export function distanceToSegment(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
}

// A call ending (or a new one) forgets the board.
onCallChange(() => reset())

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useBoard = () => useSyncExternalStore(subscribe, () => state)
export const getBoard = () => state

/** Whether the user may clear the board or end it for everyone. */
export const mayIEnd = () => !!attached && mayEnd(attached.selfId)

/** Tests: everything back to the start. */
export function resetBoardForTests() {
  reset()
  mine.length = 0
  ended.clear()
  endedHere = undefined
  attached = undefined
}
