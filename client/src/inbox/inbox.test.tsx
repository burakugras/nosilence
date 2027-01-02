// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InboxItem } from '../api/inbox'
import type { Message } from '../api/messages'
import { emitUserEventForTests } from '../gateway/userLive'
import { InboxButton } from './InboxButton'
import { Toaster } from '../ui/Toaster'
import { InboxPanel } from './InboxPanel'
import { resetInboxForTests, setInboxApiForTests, setInboxOpen } from './inboxStore'

const seen = vi.fn(async () => {})

beforeEach(() => {
  seen.mockClear()
  setInboxApiForTests({ inboxCount: async () => 3, markInboxSeen: seen })
})
afterEach(() => act(() => resetInboxForTests()))

const message = (over: Partial<Message>): Message =>
  ({
    id: 'm1',
    seq: 1,
    channel_id: 'ch1',
    text: 'hello there',
    author: { id: 'u2', display_name: 'Deniz' },
    inserted_at: new Date().toISOString(),
    attachments: [],
    ...over,
  }) as Message

const item = (over: Partial<InboxItem>, m: Partial<Message> = {}): InboxItem =>
  ({
    place: 'channel',
    kind: 'mention',
    community_id: 'c1',
    community_name: 'Club',
    channel_name: 'general',
    channel_kind: 'text',
    unread: true,
    message: message(m),
    ...over,
  }) as InboxItem

describe('the inbox badge (ADR 0049)', () => {
  it('counts what came since the user looked; opening clears it everywhere', async () => {
    render(<InboxButton />)
    expect(screen.getByRole('button', { name: 'Inbox' })).toBeInTheDocument()

    await act(async () => emitUserEventForTests('joined', {}))
    expect(screen.getByRole('button', { name: 'Inbox, 3 new' })).toBeInTheDocument()
    act(() => emitUserEventForTests('inbox_new', { message_id: 'x' }))
    expect(screen.getByRole('button', { name: 'Inbox, 4 new' })).toHaveTextContent('4')

    // Looked at on another device: nothing since, on the server.
    setInboxApiForTests({ inboxCount: async () => 0 })
    await act(async () => emitUserEventForTests('inbox_seen', {}))
    expect(screen.getByRole('button', { name: 'Inbox' })).toBeInTheDocument()

    // The word comes after a newer item: the server's count stands.
    act(() => emitUserEventForTests('inbox_new', { message_id: 'w' }))
    setInboxApiForTests({ inboxCount: async () => 1 })
    await act(async () => emitUserEventForTests('inbox_seen', {}))
    expect(screen.getByRole('button', { name: 'Inbox, 1 new' })).toBeInTheDocument()
    setInboxApiForTests({ inboxCount: async () => 0 })
    await act(async () => emitUserEventForTests('inbox_seen', {}))

    act(() => emitUserEventForTests('inbox_new', { message_id: 'y' }))
    fireEvent.click(screen.getByRole('button', { name: 'Inbox, 1 new' }))
    expect(screen.getByRole('button', { name: 'Inbox' })).toHaveAttribute('aria-pressed', 'true')
    expect(seen).toHaveBeenCalledTimes(1)

    // One deleted counts no more (ADR 0215).
    fireEvent.click(screen.getByRole('button', { name: 'Inbox' }))
    act(() => emitUserEventForTests('inbox_new', { message_id: 'q' }))
    expect(screen.getByRole('button', { name: 'Inbox, 1 new' })).toBeInTheDocument()
    await act(async () => emitUserEventForTests('messages_gone', { ids: ['q'] }))
    fireEvent.click(screen.getByRole('button', { name: 'Inbox' }))
    seen.mockClear()

    // While it is open, a new item is seen at once.
    act(() => emitUserEventForTests('inbox_new', { message_id: 'z' }))
    expect(screen.getByRole('button', { name: 'Inbox' })).toBeInTheDocument()
    expect(seen).toHaveBeenCalledTimes(1)
  })
})

describe('the inbox panel', () => {
  const open = async (i: InboxItem) => i.message as Message

  it('shows why each is there, quotes what a reply answers, and marks unread', async () => {
    const load = vi.fn(async () => ({
      items: [
        item(
          { kind: 'reply' },
          {
            id: 'm2',
            text: 'yes, tonight',
            reply_to: { id: 'm0', text: 'game tonight?', author: { id: 'me', display_name: 'Me' } },
          },
        ),
        item({ kind: 'everyone', unread: false }, { id: 'm3', mention: 'here', text: 'news' }),
        item({}, { id: 'm4', text: 'hey **you**' }),
      ],
      next: 'm4',
      group_chats: true,
    }))
    act(() => setInboxOpen(true))
    render(<InboxPanel currentUserId="me" load={load} open={open} />)

    const list = await screen.findByRole('list')
    const [reply, here, mention] = within(list).getAllByRole('listitem')
    expect(reply).toHaveClass('unread')
    expect(reply).toHaveTextContent('Replied to you')
    expect(reply).toHaveTextContent('game tonight?')
    expect(reply).toHaveTextContent('#general · Club')
    expect(here).not.toHaveClass('unread')
    expect(here).toHaveTextContent('@here')
    expect(mention).toHaveTextContent('Mentioned you')
    expect(mention).toHaveTextContent('hey you')

    // Filters ask the server again.
    fireEvent.click(screen.getByRole('button', { name: 'Replies' }))
    await vi.waitFor(() =>
      expect(load).toHaveBeenLastCalledWith({ kind: 'replies', unread: false, before: undefined }),
    )
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unread only' }))
    await vi.waitFor(() =>
      expect(load).toHaveBeenLastCalledWith({ kind: 'replies', unread: true, before: undefined }),
    )

    // Older ones.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Older' })))
    expect(load).toHaveBeenLastCalledWith({ kind: 'replies', unread: true, before: 'm4' })
  })

  it('says when there is nothing, and when all is read', async () => {
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items: [], next: null, group_chats: true })}
        open={open}
      />,
    )
    expect(await screen.findByText('Nothing here yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unread only' }))
    expect(await screen.findByText('All caught up.')).toBeInTheDocument()
  })

  it('shows group chats, and they can be left out', async () => {
    const group = {
      place: 'group',
      kind: 'mention',
      conversation_id: 'g1',
      conversation_name: 'Weekend',
      unread: true,
      message: { ...message({ text: 'you coming?' }), conversation_id: 'g1' },
    } as InboxItem
    const setGroupChats = vi.fn(async () => {})
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items: [group], next: null, group_chats: true })}
        open={open}
        setGroupChats={setGroupChats}
      />,
    )
    const [only] = within(await screen.findByRole('list')).getAllByRole('listitem')
    expect(only).toHaveTextContent('Weekend · Group chat')
    expect(only).toHaveTextContent('you coming?')

    const toggle = screen.getByRole('checkbox', { name: 'Group chats' })
    expect(toggle).toBeChecked()
    await act(async () => fireEvent.click(toggle))
    expect(setGroupChats).toHaveBeenCalledWith(false)
    expect(toggle).not.toBeChecked()
  })

  it('shows missed calls, with their own filter and hint (ADR 0112)', async () => {
    const missed = {
      place: 'direct',
      kind: 'call',
      conversation_id: 'd1',
      conversation_name: null,
      unread: true,
      message: {
        ...message({ text: '' }),
        conversation_id: 'd1',
        call: { duration_s: 0, missed: true },
      },
    } as InboxItem
    const load = vi.fn(async ({ kind }: { kind?: string } = {}) => ({
      items: kind === 'calls' || kind === 'all' ? [missed] : [],
      next: null,
      group_chats: true,
    }))
    render(<InboxPanel currentUserId="me" load={load} open={open} />)
    const [only] = within(await screen.findByRole('list')).getAllByRole('listitem')
    expect(only).toHaveTextContent('Direct message')
    expect(only).toHaveTextContent('Deniz')
    expect(only).toHaveTextContent('Missed call')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Calls' })))
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'calls' }))
    expect(screen.getByRole('button', { name: 'Calls' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows a join on the user own group post, by who joined (ADR 0118)', async () => {
    const post = item(
      {
        kind: 'group',
        group: {
          joined: [{ id: 'u3', display_name: 'Ayşe', avatar: null }],
          count: 4,
          size: 4,
        },
      },
      { text: 'Deep Rock', author: { id: 'me', display_name: 'Me' } as Message['author'] },
    )
    const load = vi.fn(async ({ kind }: { kind?: string } = {}) => ({
      items: kind === 'groups' || kind === 'all' ? [post] : [],
      next: null,
      group_chats: true,
    }))
    render(<InboxPanel currentUserId="me" load={load} open={open} />)
    const [only] = within(await screen.findByRole('list')).getAllByRole('listitem')
    expect(only).toHaveTextContent('Ayşe')
    expect(only).not.toHaveTextContent('Me')
    expect(only).toHaveTextContent('joined · full 4/4')
    expect(only).toHaveTextContent('Deep Rock')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Groups' })))
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'groups' }))
  })

  it('says where missed calls show up when there are none', async () => {
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items: [], next: null, group_chats: true })}
        open={open}
      />,
    )
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Calls' })))
    expect(await screen.findByText(/When you miss a call/)).toBeInTheDocument()
  })
})

describe('mentions in the inbox (ADR 0140)', () => {
  it('shows a mention by the display name, asking for each place once', async () => {
    const people = vi.fn(async () => [{ username: 'burak', display_name: 'Burak' }])
    const items = [
      item({}, { id: 'm1', text: '@burak can you lead?', mentions: ['me'] }),
      item({}, { id: 'm2', text: '@burak and again', mentions: ['me'] }),
      item({ kind: 'reply' }, { id: 'm3', text: 'no mention @burak here' }),
    ]
    act(() => setInboxOpen(true))
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items, next: null, group_chats: true })}
        open={async (i) => i.message as Message}
        people={people}
      />,
    )
    const list = await screen.findByRole('list')
    const [first, second, third] = within(list).getAllByRole('listitem')
    expect(first).toHaveTextContent('@Burak can you lead?')
    expect(second).toHaveTextContent('@Burak and again')
    // Without mentions the text is left as written.
    expect(third).toHaveTextContent('no mention @burak here')
    expect(people).toHaveBeenCalledTimes(1)
    expect(people).toHaveBeenCalledWith({ communityId: 'c1' })
  })
})

describe('reminders still to come (ADR 0152)', () => {
  const inAnHour = new Date(Date.now() + 3_600_000).toISOString()
  const upcoming = [
    item(
      { kind: 'reminder', unread: false, reminder: { at: inAnHour, fired_at: null } },
      { id: 'u1', text: 'pay the server' },
    ),
  ]
  const due = item(
    { kind: 'reminder', reminder: { at: inAnHour, fired_at: inAnHour } },
    { id: 'd1', text: 'call the bank' },
  )

  function show(dueItems: InboxItem[], cancel = vi.fn(async () => {})) {
    act(() => setInboxOpen(true))
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items: dueItems, next: null, group_chats: true })}
        open={async (i) => i.message as Message}
        loadUpcoming={async () => upcoming}
        cancel={cancel}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }))
    return cancel
  }

  it('shows them over the due ones, with when; the empty note waits for both', async () => {
    show([due])
    const coming = await screen.findByRole('region', { name: 'Coming up' })
    expect(coming).toHaveTextContent('pay the server')
    expect(coming).toHaveTextContent(/Reminder today|Reminder tomorrow/)
    expect(screen.getByRole('heading', { name: 'Due' })).toBeInTheDocument()
    expect(await screen.findByText('call the bank')).toBeInTheDocument()
    expect(screen.queryByText('Nothing here yet.')).toBeNull()
  })

  it('with nothing due, the reminders to come are the list; one can be cancelled', async () => {
    const cancel = show([])
    const coming = await screen.findByRole('region', { name: 'Coming up' })
    expect(screen.queryByRole('heading', { name: 'Due' })).toBeNull()
    expect(screen.queryByText(/Nothing here yet/)).toBeNull()
    fireEvent.click(within(coming).getByRole('button', { name: 'Cancel reminder' }))
    expect(cancel).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.objectContaining({ id: 'u1' }) }),
    )
  })

  it('one that could not be cancelled says so (ADR 0216)', async () => {
    render(<Toaster />)
    show(
      [],
      vi.fn(() => Promise.reject(new Error('down'))),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel reminder' }))
    expect(await screen.findByText('Could not save the reminder.')).toBeInTheDocument()
  })

  it('not having heard of those to come is not "nothing here" (ADR 0216)', async () => {
    let answer = () => Promise.reject<InboxItem[]>(new Error('down'))
    act(() => setInboxOpen(true))
    render(
      <InboxPanel
        currentUserId="me"
        load={async () => ({ items: [], next: null, group_chats: true })}
        open={async (i) => i.message as never}
        loadUpcoming={() => answer()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }))
    const again = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText(/Nothing here yet/)).toBeNull()
    answer = async () => upcoming
    fireEvent.click(again)
    expect(await screen.findByText('pay the server')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})
