// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { reminderLink, reminderNotification } from '../notifications/notifications'
import { ReminderChoices } from './ReminderChoices'
import { changeReminder, reminderAt } from './remindersStore'
import { serverDate } from '../data/clock'
import { choiceTime, reminderChoices } from './times'

const settings = { enabled: true, preview: false } as Parameters<typeof reminderNotification>[1]

describe('reminder times (ADR 0120)', () => {
  it('says beside a ready time only what its name leaves out (ADR 0197)', () => {
    const now = new Date(2026, 11, 23, 14, 0)
    expect(reminderChoices(now).map((c) => choiceTime(c, now))).toEqual([
      '14:20',
      '15:00',
      '17:00',
      '09:00',
      'Mon 09:00',
    ])
    // Past midnight, "in 3 hours" is another day.
    const late = serverDate()
    late.setHours(23, 0, 0, 0)
    expect(choiceTime(reminderChoices(late)[2], late)).toBe('tomorrow 02:00')
  })

  it('offers minutes and hours ahead, tomorrow and next Monday at nine', () => {
    // A Wednesday, 10:07:30 local time.
    const now = new Date(2026, 11, 23, 10, 7, 30)
    const [m20, h1, h3, tomorrow, week] = reminderChoices(now).map((c) => c.at)
    expect([m20.getHours(), m20.getMinutes(), m20.getSeconds()]).toEqual([10, 27, 0])
    expect([h1.getHours(), h1.getMinutes()]).toEqual([11, 7])
    expect([h3.getHours(), h3.getMinutes()]).toEqual([13, 7])
    expect([tomorrow.getDate(), tomorrow.getHours(), tomorrow.getMinutes()]).toEqual([24, 9, 0])
    expect([week.getDay(), week.getDate(), week.getHours()]).toEqual([1, 28, 9])
  })

  it('on a Monday, next week is a week ahead', () => {
    const monday = new Date(2026, 11, 28, 8, 0)
    expect(reminderChoices(monday)[4].at.getDate()).toBe(4)
  })
})

describe('Remind me (ADR 0120)', () => {
  it('sets a ready time', () => {
    const onSet = vi.fn()
    render(<ReminderChoices onSet={onSet} onCancel={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: /^In 1 hour/ }))
    expect(onSet).toHaveBeenCalledOnce()
    const at: Date = onSet.mock.calls[0][0]
    expect(Math.abs(at.getTime() - Date.now() - 3_600_000)).toBeLessThan(61_000)
  })

  it('says when the reminder is and takes it off', () => {
    const onCancel = vi.fn()
    const at = new Date(Date.now() + 2 * 3_600_000).toISOString()
    render(<ReminderChoices at={at} onSet={() => undefined} onCancel={onCancel} />)
    expect(screen.getByText(/^Reminder /)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel reminder' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('refuses a time of one own that has passed', () => {
    const onSet = vi.fn()
    render(<ReminderChoices onSet={onSet} onCancel={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pick a time' }))
    fireEvent.change(screen.getByLabelText('Remind me at'), {
      target: { value: '2020-01-01T09:00' },
    })
    // The browser's own check (min) stops it first; ours stands behind it.
    fireEvent.submit(screen.getByRole('button', { name: 'Set reminder' }).closest('form')!)
    expect(screen.getByRole('alert')).toHaveTextContent('That time has passed.')
    expect(onSet).not.toHaveBeenCalled()
  })
})

describe('the reminders kept (ADR 0120)', () => {
  it('shows a change at once and puts it back if the server refuses', async () => {
    const at = new Date(Date.now() + 3_600_000)
    const set = vi.fn(async () => undefined)
    await changeReminder('channel', 'm1', at, { set, cancel: vi.fn() })
    expect(reminderAt('channel', 'm1')).toBe(at.toISOString())

    const refused = vi.fn(async () => {
      throw new Error('no')
    })
    await expect(changeReminder('channel', 'm1', null, { set, cancel: refused })).rejects.toThrow(
      'no',
    )
    expect(reminderAt('channel', 'm1')).toBe(at.toISOString())
  })

  it('one that is refused does not take back another set meanwhile (ADR 0216)', async () => {
    const at = new Date(Date.now() + 3_600_000)
    let refuse = () => {}
    const slow = () => new Promise<void>((_, no) => (refuse = () => no(new Error('no'))))
    const cancel = vi.fn(async () => undefined)
    const first = changeReminder('channel', 'm2', at, { set: slow, cancel })
    await changeReminder('channel', 'm3', at, { set: async () => undefined, cancel })
    refuse()
    await expect(first).rejects.toThrow('no')
    expect(reminderAt('channel', 'm2')).toBeUndefined()
    expect(reminderAt('channel', 'm3')).toBe(at.toISOString())
  })
})

describe('a due reminder (ADR 0120)', () => {
  it('says where, never what, and opens the message', () => {
    const due = {
      kind: 'channel' as const,
      id: 'm1',
      community_id: 'c1',
      community_name: 'Club',
      channel_id: 'ch1',
      channel_name: 'general',
      channel_kind: 'text' as const,
      thread_id: null,
    }
    expect(reminderNotification(due, settings, 'me')).toEqual({
      title: 'Reminder',
      body: '#general in Club',
    })
    expect(reminderLink(due)).toBe('/c/c1/ch1?m=m1')
    const dm = { kind: 'conversation' as const, id: 'm2', conversation_id: 'd1' }
    expect(reminderNotification(dm, settings, 'me')?.body).toBe('In a conversation')
    expect(reminderLink(dm)).toBe('/messages/d1?m=m2')
    expect(reminderNotification(due, { ...settings, enabled: false }, 'me')).toBeNull()
  })
})
