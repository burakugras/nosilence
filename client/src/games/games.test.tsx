// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addGame,
  found,
  LOOK_MS,
  pick,
  removeGame,
  resetGamesForTests,
  setShare,
  startGames,
  useGames,
} from './games'
import { GameConsent, GameLine } from './GameViews'
import { GamesSection } from './GamesSection'
import { playedFor } from './playedFor'

const sent: (string | null)[] = []
vi.mock('../gateway/phoenixGateway', () => ({
  setPlaying: (game: string | null) => sent.push(game),
}))

function State() {
  const s = useGames()
  return <output data-testid="state">{JSON.stringify(s)}</output>
}
const state = () => JSON.parse(screen.getByTestId('state').textContent ?? '{}')

beforeEach(() => {
  resetGamesForTests()
  sent.length = 0
})
afterEach(() => vi.useRealTimers())

describe('the game being played (ADR 0117)', () => {
  it("picks Steam's game first, else one of the user's own among the open programs", () => {
    const programs = [
      { exe: 'Code.exe', title: 'Editor' },
      { exe: 'Celeste.EXE', title: 'Celeste' },
    ]
    const mine = [{ exe: 'celeste.exe', name: 'Celeste' }]
    expect(pick(' Stardew Valley ', programs, mine)).toBe('Stardew Valley')
    expect(pick(null, programs, mine)).toBe('Celeste')
    expect(pick(null, programs, [])).toBeNull()
    expect(pick('', [], mine)).toBeNull()
  })

  it('asks once a game is found; nothing is sent before the answer', () => {
    render(<State />)
    act(() => found('Celeste'))
    expect(state()).toMatchObject({ share: null, asking: 'Celeste', playing: null })
    act(() => found('Other'))
    expect(state().asking).toBe('Celeste')
    expect(sent).toEqual([])

    act(() => setShare('yes'))
    expect(state()).toMatchObject({ share: 'yes', asking: null, playing: 'Celeste' })
    expect(sent).toEqual(['Celeste'])
    act(() => found('Celeste'))
    act(() => found(null))
    expect(sent).toEqual(['Celeste', null])
    expect(localStorage.getItem('nosilence.games.share')).toBe('yes')
  })

  it('with "no", nothing is shown and the app stops looking', async () => {
    vi.useFakeTimers()
    act(() => setShare('no'))
    const detect = vi.fn(() => Promise.resolve({ steam: 'Stardew Valley', programs: [] }))
    const stop = startGames(detect, true)
    await vi.advanceTimersByTimeAsync(LOOK_MS * 2)
    expect(detect).not.toHaveBeenCalled()
    act(() => found('Stardew Valley'))
    expect(sent).toEqual([null])
    stop()
  })

  it('looks now and every half minute on the desktop app only; stopping clears it', async () => {
    vi.useFakeTimers()
    act(() => setShare('yes'))
    let steam: string | null = 'Stardew Valley'
    const detect = vi.fn(() => Promise.resolve({ steam, programs: [] }))
    expect(startGames(detect, false)).toBeTypeOf('function')
    expect(detect).not.toHaveBeenCalled()

    const stop = startGames(detect, true)
    await vi.advanceTimersByTimeAsync(0)
    expect(sent).toEqual(['Stardew Valley'])
    steam = null
    await vi.advanceTimersByTimeAsync(LOOK_MS)
    expect(detect).toHaveBeenCalledTimes(2)
    expect(sent).toEqual(['Stardew Valley', null])
    steam = 'Celeste'
    await vi.advanceTimersByTimeAsync(LOOK_MS)
    stop()
    expect(sent).toEqual(['Stardew Valley', null, 'Celeste', null])
  })

  it('keeps the user’s games on this device, by file name', () => {
    addGame({ exe: 'Celeste.exe', name: '  Celeste  ' })
    addGame({ exe: 'celeste.exe', name: 'Celeste (speedrun)' })
    addGame({ exe: 'x.exe', name: '   ' })
    expect(JSON.parse(localStorage.getItem('nosilence.games.list') ?? '')).toEqual([
      { exe: 'celeste.exe', name: 'Celeste (speedrun)' },
    ])
    removeGame('CELESTE.EXE')
    expect(localStorage.getItem('nosilence.games.list')).toBe('[]')
  })
})

describe('its views', () => {
  it('the question shows once a game is found, and its answer is kept', () => {
    render(<GameConsent />)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => found('Celeste'))
    const card = screen.getByRole('dialog', { name: 'Playing Celeste?' })
    fireEvent.click(within(card).getByRole('button', { name: 'Show it' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent).toEqual(['Celeste'])
  })

  it('"Playing" under a name; on a card, for how long', () => {
    const since = new Date(Date.now() - 65 * 60_000).toISOString()
    const { rerender } = render(<GameLine game={{ name: 'Celeste', since }} />)
    expect(screen.getByText('Celeste').closest('.game-line')).toHaveTextContent('Playing Celeste')
    rerender(<GameLine game={{ name: 'Celeste', since }} long />)
    expect(screen.getByText(/Playing/)).toHaveTextContent('Playing Celeste · 1 h 5 min')
    expect(playedFor(0)).toBe('0 min')
    expect(playedFor(120)).toBe('2 h')
  })

  it('Settings: the switch, and a game added from the open programs, renamed, removed', async () => {
    const programs = vi.fn(() =>
      Promise.resolve([
        { exe: 'Celeste.exe', title: 'Celeste' },
        { exe: 'Code.exe', title: 'Editor' },
      ]),
    )
    render(<GamesSection programs={programs} />)
    const toggle = screen.getByRole('checkbox', { name: /Show the game I play/ })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(toggle).toBeChecked()
    expect(screen.getByText('No games added yet.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add a game' }))
    const celeste = (await screen.findByText('Celeste.exe')).closest('li') as HTMLElement
    fireEvent.click(within(celeste).getByRole('button', { name: 'Add' }))
    expect(within(celeste).getByRole('button', { name: 'Added' })).toBeDisabled()

    const name = screen.getByRole('textbox', { name: 'Name shown for Celeste.exe' })
    fireEvent.change(name, { target: { value: 'Celeste Classic' } })
    fireEvent.blur(name)
    expect(localStorage.getItem('nosilence.games.list')).toContain('Celeste Classic')

    act(() => found('Celeste Classic'))
    expect(screen.getByRole('status')).toHaveTextContent('Showing now: Celeste Classic')

    fireEvent.click(screen.getByRole('button', { name: 'Remove Celeste Classic' }))
    expect(screen.getByText('No games added yet.')).toBeInTheDocument()
  })
})
