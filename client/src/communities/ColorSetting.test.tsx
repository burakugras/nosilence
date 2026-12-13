// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { communityColor, markColors } from '../ui/colors'
import { ColorSetting } from './ColorSetting'

const sent: (string | null)[] = []
let fail = false
// When set, each change waits until the test lets it through.
let held: (() => void)[] | undefined
vi.mock('../api/communities', () => ({
  setCommunityColor: (_id: string, color: string | null) => {
    sent.push(color)
    if (held) return new Promise((resolve) => held!.push(() => resolve({ community: { color } })))
    return fail
      ? Promise.reject(new Error('no'))
      : Promise.resolve({ community: { id: 'c1', color } })
  },
}))

describe('a community colour', () => {
  beforeEach(() => {
    sent.length = 0
    fail = false
    held = undefined
  })

  it('is the chosen one, else the one its id picks, the same every time', () => {
    expect(communityColor('c1', 'mint')).toBe('mint')
    expect(markColors('c1', 'mint')).toEqual(['#9ee0d2', '#ff8fb1'])
    // Unknown names (an older app, a newer palette) fall back to the id's.
    expect(communityColor('c1', 'plaid')).toBe(communityColor('c1'))
    expect(communityColor('c1', null)).toBe(communityColor('c1'))
  })

  it('the owner picks one of eight; the current one is chosen first', async () => {
    render(<ColorSetting id="c1" color="sky" />)
    const group = screen.getByRole('group', { name: 'Colour' })
    expect(screen.getAllByRole('radio')).toHaveLength(8)
    expect(screen.getByRole('radio', { name: 'Sky' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Mint' }))
    expect(screen.getByRole('radio', { name: 'Mint' })).toBeChecked()
    expect(sent).toEqual(['mint'])
    expect(group).toBeInTheDocument()
  })

  it('goes back and says so when the change fails', async () => {
    fail = true
    render(<ColorSetting id="c1" color="sky" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }))
    expect(await screen.findByText('Could not change it. Try again.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Sky' })).toBeChecked())
  })

  it('quick clicks send one change at a time, the last choice last (ADR 0081)', async () => {
    held = []
    render(<ColorSetting id="c1" color="sky" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Mint' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Sun' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }))
    // Only the first is on its way; the last choice shows.
    expect(sent).toEqual(['mint'])
    expect(screen.getByRole('radio', { name: 'Rose' })).toBeChecked()
    act(() => held!.shift()!())
    // Then the last one, skipping the one in between.
    await waitFor(() => expect(sent).toEqual(['mint', 'rose']))
    act(() => held!.shift()!())
    await waitFor(() => expect(sent).toEqual(['mint', 'rose']))
    expect(screen.getByRole('radio', { name: 'Rose' })).toBeChecked()
  })
})
