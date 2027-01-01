// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Channel, Member } from '../../api/communities'
import type { CommunityEvent } from '../../api/events'
import { ApiError } from '../../api/http'
import type { LiveEvent } from '../../gateway/types'
import { setLanguage } from '../../i18n'
import { eventNotification } from '../../notifications/notifications'
import { EventsDialog } from './EventsDialog'
import { useCommunityEvents } from './eventsStore'
import { endAfter, moment, repeatChoices, repeatText, whenText } from './eventTime'

const api = vi.hoisted(() => ({
  createEvent: vi.fn(async () => ({})),
  updateEvent: vi.fn(async () => ({})),
  deleteEvent: vi.fn(async () => undefined),
  startEvent: vi.fn(async () => undefined),
  endEvent: vi.fn(async () => undefined),
  skipEvent: vi.fn(async () => undefined),
  setInterest: vi.fn(async () => undefined),
  listEvents: vi.fn(),
}))
vi.mock('../../api/events', () => api)

const voice: Channel = { id: 'v1', name: 'Lounge', kind: 'voice', capacity: 8 } as Channel
const members = [
  { user_id: 'me', display_name: 'Burak', role: 'member' },
  { user_id: 'a', display_name: 'Ayşe', role: 'member' },
] as Member[]

const event = (change: Partial<CommunityEvent> = {}): CommunityEvent => ({
  id: 'e1',
  title: 'Game night',
  description: 'Bring snacks',
  channel_id: 'v1',
  location: null,
  starts_at: new Date(Date.now() + 3_600_000).toISOString(),
  ends_at: null,
  end_at: new Date(Date.now() + 4 * 3_600_000).toISOString(),
  status: 'scheduled',
  creator: { id: 'a', display_name: 'Ayşe' },
  interested: ['a'],
  ...change,
})

function dialog(events: CommunityEvent[], canManage: boolean, onJoin = vi.fn()) {
  const onChanged = vi.fn()
  render(
    <EventsDialog
      communityId="c1"
      events={events}
      channels={[voice]}
      members={members}
      currentUserId="me"
      canManage={canManage}
      onJoin={onJoin}
      onChanged={onChanged}
      onClose={() => {}}
    />,
  )
  return { onChanged, onJoin }
}

afterEach(() => vi.clearAllMocks())

/** Says yes in the app's confirm dialog (ADR 0097). */
const confirmWith = async (action: string) =>
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }),
  )

describe('event times (ADR 0045)', () => {
  it('reads the form in local time; an end earlier than the start is the next day', () => {
    const start = moment('2026-12-06', '21:00')!
    expect(start.getHours()).toBe(21)
    expect(endAfter(start, '23:30')!.getDate()).toBe(6)
    expect(endAfter(start, '01:00')!.getDate()).toBe(7)
    expect(moment('', '21:00')).toBeUndefined()
  })

  it('says when in words', () => {
    const now = new Date(2026, 11, 3, 12, 0)
    expect(whenText(new Date(2026, 11, 3, 21, 0).toISOString(), null, now)).toBe('Today 21:00')
    expect(
      whenText(
        new Date(2026, 11, 4, 21, 0).toISOString(),
        new Date(2026, 11, 4, 23, 0).toISOString(),
        now,
      ),
    ).toBe('Tomorrow 21:00–23:00')
    expect(whenText(new Date(2027, 0, 8, 9, 5).toISOString(), null, now)).toBe('8 Jan 2027 09:05')
  })
})

describe('the events dialog', () => {
  it('a member sees the event, who is interested, and says they are too', async () => {
    const { onChanged } = dialog([event()], false)
    const card = screen.getByRole('listitem', { name: 'Game night' })
    expect(card).toHaveTextContent('Lounge')
    expect(card).toHaveTextContent('Bring snacks')
    expect(card).toHaveTextContent('1 interested: Ayşe')
    // No moderator controls, no New event.
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: /New event/ })).toBeNull()

    await act(async () =>
      fireEvent.click(within(card).getByRole('button', { name: "I'm interested" })),
    )
    expect(api.setInterest).toHaveBeenCalledWith('e1', true)
    expect(onChanged).toHaveBeenCalled()
  })

  it('a live event comes first with Join', () => {
    const { onJoin } = dialog(
      [
        event({ id: 'later', title: 'Quiz', location: 'Online', channel_id: null }),
        event({ status: 'live', interested: ['me', 'a'] }),
      ],
      false,
    )
    const cards = screen.getAllByRole('listitem')
    expect(cards[0]).toHaveTextContent('Happening now')
    // The user is "you", first (ADR 0088).
    expect(cards[0]).toHaveTextContent('2 interested: you, Ayşe')
    expect(within(cards[0]).getByRole('button', { name: 'Interested' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(cards[1]).toHaveTextContent('Online')
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Join' }))
    expect(onJoin).toHaveBeenCalledWith(voice)
  })

  it('a moderator creates an event in a voice channel', async () => {
    dialog([], true)
    expect(screen.getByText(/No events planned/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /New event/ }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' Movie night ' } })
    fireEvent.change(screen.getByLabelText('Ends (optional)'), { target: { value: '23:30' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    expect(api.createEvent).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        title: 'Movie night',
        channel_id: 'v1',
        location: null,
        description: null,
      }),
    )
    const [, fields] = api.createEvent.mock.calls[0] as unknown as [
      string,
      { starts_at: string; ends_at: string },
    ]
    expect(new Date(fields.ends_at) > new Date(fields.starts_at)).toBe(true)
  })

  it('a moderator writes a place, and a missing one is said', async () => {
    dialog([], true)
    fireEvent.click(screen.getByRole('button', { name: /New event/ }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Picnic' } })
    fireEvent.click(screen.getByLabelText('Somewhere else'))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    expect(screen.getByText('Write where it is.')).toBeInTheDocument()
    expect(api.createEvent).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Place'), { target: { value: 'Park' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    expect(api.createEvent).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ channel_id: null, location: 'Park' }),
    )
  })

  it('a problem shows under its field, which takes the focus (ADR 0104)', async () => {
    dialog([], true)
    fireEvent.click(screen.getByRole('button', { name: /New event/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    const title = screen.getByLabelText('Title')
    const error = screen.getByRole('alert')
    expect(error).toHaveTextContent('Give the event a title.')
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(title).toHaveAccessibleDescription('Give the event a title.')
    expect(title).toHaveFocus()
    // Right under the title, not at the end of the form.
    expect(title.closest('section')).toContainElement(error)
    expect(api.createEvent).not.toHaveBeenCalled()

    // What the server turns down is said under that field too.
    api.createEvent.mockRejectedValueOnce(
      new ApiError('Please check the form.', 422, { ends_at: ['must be after the start'] }),
    )
    fireEvent.change(title, { target: { value: 'Quiz' } })
    fireEvent.change(screen.getByLabelText('Ends (optional)'), { target: { value: '23:30' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    const end = screen.getByLabelText('Ends (optional)')
    expect(screen.getByRole('alert')).toHaveTextContent('The end must be after the start.')
    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveFocus()
    expect(title).not.toHaveAttribute('aria-invalid')
  })

  it('a moderator starts, ends and deletes', async () => {
    dialog([event(), event({ id: 'e2', title: 'Live one', status: 'live' })], true)
    const [live, planned] = screen.getAllByRole('listitem')
    await act(async () =>
      fireEvent.click(within(planned).getByRole('button', { name: 'Start now' })),
    )
    expect(api.startEvent).toHaveBeenCalledWith('e1', expect.any(String))
    await act(async () => fireEvent.click(within(live).getByRole('button', { name: 'End event' })))
    expect(api.endEvent).toHaveBeenCalledWith('e2', expect.any(String))
    await act(async () => fireEvent.click(within(planned).getByRole('button', { name: 'Delete' })))
    await act(() => confirmWith('Delete'))
    expect(api.deleteEvent).toHaveBeenCalledWith('e1')
  })
})

describe('repeating events (ADR 0066)', () => {
  it('names the choices and the rule on the clock of its time zone', () => {
    // Tuesday 12 January 2027, 21:00 in Istanbul: the second Tuesday.
    const first = new Date('2027-01-12T18:00:00Z')
    expect(repeatChoices(first, 'Europe/Istanbul').map((c) => c.label)).toEqual([
      'Every day',
      'Every week on Tuesday',
      'Every 2 weeks on Tuesday',
      'Every month on the second Tuesday',
    ])
    // The fifth Tuesday of March is "the last".
    expect(repeatChoices(new Date('2027-03-30T18:00:00Z'), 'Europe/Istanbul')[3].label).toBe(
      'Every month on the last Tuesday',
    )
    expect(
      repeatText({
        repeat: 'weekly',
        time_zone: 'Europe/Istanbul',
        repeat_until: '2027-03-31',
        series_start: first.toISOString(),
        starts_at: first.toISOString(),
      }),
    ).toMatch(/^Every week on Tuesday · until 31 Mar 2027$/)
    expect(
      repeatText({ repeat: null, time_zone: null, repeat_until: null, starts_at: '' }),
    ).toBeUndefined()
  })

  it("the Russian ordinal follows the weekday's gender (ADR 0180)", async () => {
    await setLanguage('ru')
    try {
      const monthly = (day: string) =>
        repeatChoices(new Date(`${day}T12:00:00Z`), 'Europe/Istanbul')[3].label
      expect(monthly('2027-01-12')).toBe('Каждый месяц: второй вторник')
      expect(monthly('2027-01-13')).toBe('Каждый месяц: вторая среда')
      expect(monthly('2027-01-10')).toBe('Каждый месяц: второе воскресенье')
      expect(monthly('2027-01-30')).toBe('Каждый месяц: последняя суббота')
    } finally {
      await setLanguage('en')
    }
  })

  it('a moderator makes an event repeat every week, until a day', async () => {
    dialog([], true)
    fireEvent.click(screen.getByRole('button', { name: /New event/ }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Game night' } })
    const repeats = screen.getByLabelText('Repeats')
    const weekly = within(repeats).getByRole('option', { name: /^Every week on / })
    fireEvent.change(repeats, { target: { value: 'weekly' } })
    expect(weekly).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Last day (optional)'), {
      target: { value: '2000-01-01' },
    })
    // The browser stops it first (the field's min); the form says it too.
    const form = screen.getByRole('button', { name: 'Create event' }).closest('form')!
    await act(async () => fireEvent.submit(form))
    expect(screen.getByText('The last day is before the first.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Last day (optional)'), {
      target: { value: '2099-12-31' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create event' })))
    expect(api.createEvent).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        repeat: 'weekly',
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        repeat_until: '2099-12-31',
      }),
    )
  })

  it('a repeating card says how it repeats; a moderator skips a time or ends this one', async () => {
    const rule = {
      repeat: 'weekly' as const,
      time_zone: 'Europe/Istanbul',
      repeat_until: null,
      series_start: '2027-01-12T18:00:00Z',
    }
    dialog([event(rule), event({ ...rule, id: 'e2', title: 'Live one', status: 'live' })], true)
    const [live, planned] = screen.getAllByRole('listitem')
    expect(within(planned).getByText('Every week on Tuesday')).toBeInTheDocument()
    await act(async () =>
      fireEvent.click(within(planned).getByRole('button', { name: 'Skip this time' })),
    )
    expect(api.skipEvent).toHaveBeenCalledWith('e1', expect.any(String))
    expect(within(live).queryByRole('button', { name: 'Skip this time' })).toBeNull()
    await act(async () =>
      fireEvent.click(within(live).getByRole('button', { name: 'End this time' })),
    )
    expect(api.endEvent).toHaveBeenCalledWith('e2', expect.any(String))
  })
})

describe('keeping the list current', () => {
  it('loads, and loads again when the events change or after a reconnect', async () => {
    const handlers = new Set<(e: LiveEvent) => void>()
    const subscribe = (h: (e: LiveEvent) => void) => {
      handlers.add(h)
      return () => {
        handlers.delete(h)
      }
    }
    const load = vi.fn(async () => [event()])
    const { result, rerender } = renderHook(
      ({ generation }) => useCommunityEvents('c1', { generation, subscribe }, load),
      { initialProps: { generation: 0 } },
    )
    await vi.waitFor(() => expect(result.current.events).toHaveLength(1))
    act(() => handlers.forEach((h) => h({ type: 'events_changed' })))
    expect(load).toHaveBeenCalledTimes(2)
    rerender({ generation: 1 })
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('shows the last list at once on a return, then the fresh one (ADR 0088)', async () => {
    const subscribe = () => () => {}
    const first = renderHook(() =>
      useCommunityEvents('c9', { generation: 0, subscribe }, async () => [event()]),
    )
    await vi.waitFor(() => expect(first.result.current.events).toHaveLength(1))
    first.unmount()
    let resolve!: (list: ReturnType<typeof event>[]) => void
    const slow = () => new Promise<ReturnType<typeof event>[]>((r) => (resolve = r))
    const again = renderHook(() => useCommunityEvents('c9', { generation: 0, subscribe }, slow))
    // Before the server answers, the kept list.
    expect(again.result.current.events).toHaveLength(1)
    await act(async () => resolve([]))
    expect(again.result.current.events).toHaveLength(0)
    // Another community never shows this one's list.
    const other = renderHook(() =>
      useCommunityEvents('c10', { generation: 0, subscribe }, () => new Promise(() => {})),
    )
    expect(other.result.current.events).toHaveLength(0)
  })

  it('not heard of is not none (ADR 0210)', async () => {
    const subscribe = () => () => {}
    const load = vi.fn<() => Promise<ReturnType<typeof event>[]>>()
    load.mockRejectedValueOnce(new Error('away')).mockResolvedValue([])
    const { result } = renderHook(() =>
      useCommunityEvents('c11', { generation: 0, subscribe }, load),
    )
    expect(result.current.missing).toBe('waiting')
    await vi.waitFor(() => expect(result.current.missing).toBe('failed'))
    await act(async () => void result.current.reload())
    await vi.waitFor(() => expect(result.current.missing).toBeUndefined())
  })
})

describe('the notification when an event starts', () => {
  const notice = {
    event_id: 'e1',
    community_id: 'c1',
    community_name: 'Board Games',
    title: 'Game night',
    channel_id: 'v1',
  }
  it('names it, only while the app is in the background', () => {
    const on = { enabled: true, preview: false }
    expect(eventNotification(notice, on, false)).toEqual({
      title: 'Game night is starting',
      body: 'Event in Board Games',
    })
    expect(eventNotification(notice, on, true)).toBeNull()
    expect(eventNotification(notice, { ...on, enabled: false }, false)).toBeNull()
  })
})
