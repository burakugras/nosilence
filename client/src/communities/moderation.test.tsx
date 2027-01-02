// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Member } from '../api/communities'
import { BansSection, ModerationLogSection } from './ModerationSections'
import { ModerationPopover } from './ModerationPopover'
import { removalText } from './roles'
import { isTimedOut, useTimeoutNote } from './timeouts'

const calls: unknown[][] = []

vi.mock('../api/moderation', () => ({
  ban: (...args: unknown[]) => {
    calls.push(['ban', ...args])
    return Promise.resolve()
  },
  timeOut: (...args: unknown[]) => {
    calls.push(['timeOut', ...args])
    return Promise.resolve('2026-12-08T18:30:00Z')
  },
  unban: (...args: unknown[]) => {
    calls.push(['unban', ...args])
    return Promise.resolve()
  },
  listBans: () =>
    Promise.resolve([
      {
        user: { id: 'u3', display_name: 'Cem', username: 'cem' },
        banned_by: 'Mod',
        reason: 'spam',
        banned_at: '2026-12-01T10:00:00Z',
      },
    ]),
  moderationLog: () =>
    Promise.resolve({
      kept_days: 90,
      entries: [
        {
          id: 'e1',
          action: 'ban',
          actor: 'Mod',
          target: { id: 'u3', display_name: 'Cem', username: 'cem' },
          reason: 'spam',
          details: { deleted_messages: 4 },
          at: '2026-12-01T10:00:00Z',
        },
        {
          id: 'e2',
          action: 'end_timeout',
          actor: null,
          target: { id: null, display_name: null, username: null },
          reason: null,
          details: {},
          at: '2026-12-01T09:00:00Z',
        },
      ],
    }),
}))

const cem: Member = { user_id: 'u3', display_name: 'Cem', username: 'cem', role: 'member' }

/** Says yes in the app's confirm dialog (ADR 0097). */
const confirmWith = async (action: string) =>
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }),
  )

describe('moderation (ADR 0034)', () => {
  afterEach(() => {
    calls.length = 0
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('a ban sends the reason and how far back to delete', async () => {
    const onDone = vi.fn()
    const onClose = vi.fn()
    render(
      <ModerationPopover
        kind="ban"
        communityId="c1"
        member={cem}
        anchor={document.body}
        onClose={onClose}
        onDone={onDone}
      />,
    )
    fireEvent.change(screen.getByLabelText('Delete their messages'), { target: { value: '24h' } })
    fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: '  spam ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ban' }))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(calls).toEqual([['ban', 'c1', 'u3', { reason: 'spam', delete_messages: '24h' }]])
    expect(onDone).toHaveBeenCalledWith('Cem is banned.')
  })

  it('says that a moderator’s links stop with a ban (ADR 0213)', () => {
    const show = (member: Member) => (
      <ModerationPopover
        kind="ban"
        communityId="c1"
        member={member}
        anchor={document.body}
        onClose={() => undefined}
      />
    )
    const { rerender } = render(show(cem))
    expect(screen.queryByText(/links they made/)).toBeNull()
    rerender(show({ ...cem, role: 'moderator' }))
    expect(screen.getByText(/links they made/)).toBeVisible()
    expect(removalText(cem)).toBe('Remove Cem from this community?')
    expect(removalText({ ...cem, role: 'moderator' })).toMatch(/links they made stop working\.$/)
  })

  it('a timeout offers the lengths, ten minutes first', async () => {
    const onDone = vi.fn()
    render(
      <ModerationPopover
        kind="timeout"
        communityId="c1"
        member={cem}
        anchor={document.body}
        onClose={() => undefined}
        onDone={onDone}
      />,
    )
    const length = screen.getByLabelText('For how long') as HTMLSelectElement
    expect(length.value).toBe('600')
    expect(within(length).getAllByRole('option')).toHaveLength(6)
    fireEvent.change(length, { target: { value: '3600' } })
    fireEvent.click(screen.getByRole('button', { name: 'Time out' }))
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(calls).toEqual([['timeOut', 'c1', 'u3', 3600, undefined]])
    expect(onDone.mock.calls[0][0]).toMatch(/^Cem is timed out until /)
  })

  it('the message box note lasts until the timeout ends, then goes by itself', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const until = '2026-12-01T10:01:00Z'
    expect(isTimedOut({ timed_out_until: until })).toBe(true)
    const { result } = renderHook(() => useTimeoutNote({ ...cem, timed_out_until: until }))
    expect(result.current).toMatch(/^You are timed out until /)
    act(() => vi.advanceTimersByTime(61_000))
    expect(result.current).toBeUndefined()
    expect(isTimedOut({ timed_out_until: until })).toBe(false)
  })

  it('coming back to the bans shows them at once, with no loading shape', async () => {
    const first = render(<BansSection communityId="c1" />)
    await screen.findByRole('list', { name: 'Bans' })
    first.unmount()

    render(<BansSection communityId="c1" />)
    expect(screen.getByRole('list', { name: 'Bans' })).toHaveTextContent('Cem (@cem)')
    expect(screen.queryByRole('status')).toBeNull()
    await act(async () => {})
  })

  it('bans can be lifted; the log reads as sentences', async () => {
    render(<BansSection communityId="c1" />)
    const list = await screen.findByRole('list', { name: 'Bans' })
    expect(list).toHaveTextContent('Cem (@cem)')
    expect(list).toHaveTextContent('by Mod · spam')
    fireEvent.click(within(list).getByRole('button', { name: 'Unban' }))
    await confirmWith('Unban')
    expect(await screen.findByText('Cem is unbanned.')).toBeInTheDocument()
    expect(calls).toEqual([['unban', 'c1', 'u3']])

    render(<ModerationLogSection communityId="c1" />)
    const log = await screen.findByRole('list', { name: 'Moderation log' })
    expect(log).toHaveTextContent('Mod banned Cem (@cem) and deleted 4 messages')
    expect(log).toHaveTextContent('Deleted user removed the timeout of Deleted user')
  })
})
