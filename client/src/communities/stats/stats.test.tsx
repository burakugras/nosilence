// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CommunityStats } from '../../api/stats'
import { StatsSection } from './StatsSection'
import { hoursOf, localDay, niceMax } from './scale'

// 25 Nov to 24 Dec: most on the last day.
const days = Array.from({ length: 30 }, (_, i) => ({
  day: i < 6 ? `2026-11-${25 + i}` : `2026-12-${String(i - 5).padStart(2, '0')}`,
  messages: i === 29 ? 12 : 1,
  active: i === 29 ? 3 : 1,
  voice_minutes: i === 28 ? 90 : 0,
  joined: i === 29 ? 2 : 0,
  left: i === 10 ? 1 : 0,
}))

const stats: CommunityStats = {
  days,
  hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 60 : h === 22 ? 30 : 0)),
  active_7: 3,
  active_30: 4,
  members: 9,
  channels: [
    { id: 'c1', name: 'general', kind: 'text', messages: 30 },
    { id: 'c2', name: 'Lounge', kind: 'voice', messages: 11 },
  ],
  invites: [
    { id: 'i1', created_by: 'Ayşe', created_at: '2026-12-01T10:00:00Z', active: false, joined: 2 },
  ],
}

const getStats = vi.fn((_id: string) => Promise.resolve(stats))
vi.mock('../../api/stats', () => ({ getStats: (id: string) => getStats(id) }))

describe('community statistics (ADR 0132)', () => {
  it('scales to a round top, reads days locally, says minutes or hours', () => {
    expect(niceMax([0, 0])).toBe(1)
    expect(niceMax([3, 7])).toBe(10)
    expect(niceMax([12])).toBe(20)
    expect(niceMax([41])).toBe(50)
    expect(niceMax([23])).toBe(25)
    expect(niceMax([2.2])).toBe(5)
    expect(localDay('2026-12-24').getDate()).toBe(24)
    expect(hoursOf(45)).toEqual({ value: 45, unit: 'min' })
    expect(hoursOf(90)).toEqual({ value: 1.5, unit: 'h' })
  })

  it('shows the tiles, the charts and the lists', async () => {
    render(<StatsSection communityId="k1" />)
    expect(await screen.findByText('Active this week')).toBeInTheDocument()
    expect(getStats).toHaveBeenCalledWith('k1')
    expect(screen.getByText('+2 joined, −1 left')).toBeInTheDocument()
    expect(screen.getByText('Busiest around 21:00')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Messages per day: 41 messages/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Busiest hours in voice/ })).toBeInTheDocument()
    expect(screen.getByText('30 messages')).toBeInTheDocument()
    expect(screen.getByText(/Made by Ayşe/)).toHaveTextContent('no longer works')
    expect(screen.getByText('2 joined')).toBeInTheDocument()
  })

  it('nothing written or said yet: no empty charts, the invites still (ADR 0146)', async () => {
    const quiet = {
      ...stats,
      days: days.map((d) => ({ ...d, messages: 0, active: 0, voice_minutes: 0 })),
      hours: Array.from({ length: 24 }, () => 0),
      channels: [],
    }
    getStats.mockImplementationOnce(() => Promise.resolve(quiet))
    render(<StatsSection communityId="k2" />)
    expect(await screen.findByText(/Nothing yet/)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /per day/ })).toBeNull()
    expect(screen.queryByText(/No messages yet/)).toBeNull()
    expect(screen.getByText(/Made by Ayşe/)).toBeInTheDocument()
  })

  it('a few messages are fewer than one a day, not none (ADR 0176)', async () => {
    const few = days.map((d, i) => ({ ...d, messages: i === 29 ? 5 : 0 }))
    getStats.mockImplementationOnce(() => Promise.resolve({ ...stats, days: few }))
    render(<StatsSection communityId="k3" />)
    expect(await screen.findByText('less than 1 a day')).toBeInTheDocument()
    expect(screen.queryByText('0 a day')).toBeNull()
  })

  it('arrow keys pick a bar, said aloud; the table holds every value', async () => {
    render(<StatsSection communityId="k1" />)
    const plot = await screen.findByRole('img', { name: /^Messages per day/ })
    fireEvent.keyDown(plot, { key: 'End' })
    expect(within(plot.parentElement!).getByText(/: 12 messages$/)).toBeInTheDocument()
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    expect(within(plot.parentElement!).getByText(/: 1 message$/)).toBeInTheDocument()
    const table = within(plot.closest('figure')!).getByRole('table', { hidden: true })
    expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(30)
  })
})
