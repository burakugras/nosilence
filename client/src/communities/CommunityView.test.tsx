// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchTheRest } from '../ui/later'
import { ApiError } from '../api/http'
import type { Message } from '../api/messages'
import type { CommunityListener, ConnectCommunity } from '../gateway/types'
import { GatewayContext } from '../gateway/useCommunityLive'
import { AppLayout } from '../layout/AppLayout'
import { closeDialog } from '../settings/settingsDialog'
import { closeSearch } from '../search/searchStore'
import { personAudio, resetPeopleAudioForTests } from '../voice/peopleAudio'

// Addresses hold real ids (UUIDs).
const C = '0c100000-0000-4000-8000-000000000001'
const VOICE = '0c400000-0000-4000-8000-000000000001'
const T1 = '07100000-0000-4000-8000-000000000001'
const T2 = '07200000-0000-4000-8000-000000000002'
const T3 = '07300000-0000-4000-8000-000000000003'

// Plain functions instead of vi.fn for anything that may reject (see RegisterPage.test.tsx).
let newsUnread = 4
let role: 'owner' | 'moderator' | 'member' = 'owner'
const extraMembers: {
  user_id: string
  display_name: string
  role: 'owner' | 'moderator' | 'member'
}[] = []
vi.mock('../api/communities', () => ({
  getCommunity: () =>
    Promise.resolve({
      community: { id: C, name: 'Ekip', role },
      channels: [
        { id: VOICE, name: 'General', kind: 'voice', capacity: 8 },
        // The server still counts two mentions in the channel that opens first.
        { id: T1, name: 'general', kind: 'text', capacity: null, unread: 0, mentions: 2 },
        { id: T2, name: 'news', kind: 'text', capacity: null, unread: newsUnread },
      ],
    }),
  listMembers: () =>
    Promise.resolve([
      { user_id: 'u1', display_name: 'Burak', role },
      { user_id: 'u2', display_name: 'Ayşe', role: 'member' },
      ...extraMembers,
    ]),
  listInvites: () => Promise.resolve([]),
  disconnectVoice: () =>
    disconnectError ? Promise.reject(disconnectError) : Promise.resolve(undefined),
  getTransfer: () => Promise.resolve({ transfer: null, handover_available_at: null }),
  listOffers: () => Promise.resolve([]),
  listCommunities: () => Promise.resolve([]),
  renameCommunity: (_id: string, name: string) => {
    renamed.push(name)
    return Promise.resolve({ community: { id: C, name } })
  },
}))
const renamed: string[] = []
let disconnectError: ApiError | undefined

// The community's events, for the lobby.
let lobbyEvents: unknown[] = []
vi.mock('../api/events', async (original) => ({
  ...(await original<typeof import('../api/events')>()),
  listEvents: () => Promise.resolve(lobbyEvents),
}))

let joinError: ApiError | undefined
vi.mock('../api/voice', () => ({
  requestChannelJoin: () =>
    joinError ? Promise.reject(joinError) : new Promise(() => {}) /* never connects here */,
}))

const message = (id: string, text: string, authorId = 'u2'): Message => ({
  id,
  seq: id.length,
  channel_id: T1,
  text,
  author: { id: authorId, display_name: authorId === 'u1' ? 'Burak' : 'Ayşe' },
  inserted_at: `2026-11-19T10:00:0${id.length}.000000Z`,
})

const sent: string[] = []
// Messages the fake server also returns after a reconnect.
const stored: Message[] = []
vi.mock('../api/messages', () => ({
  listMessages: () =>
    Promise.resolve({
      messages: [message('m1', 'hello'), ...stored],
      has_more: false,
      read: { message_id: 'm1', seq: 2 },
    }),
  markRead: () => Promise.resolve(),
  reactToMessage: () => Promise.resolve(),
  listReactors: () => Promise.resolve({ names: [], total: 0 }),
  listPollVoters: () => Promise.resolve({ names: [], total: 0 }),
  votePoll: () => Promise.resolve(),
  endPoll: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
  pinMessage: () => Promise.resolve(),
  sendMessage: (_channel: string, text: string) => {
    sent.push(text)
    return Promise.resolve({ ...message('m22', text, 'u1') })
  },
  deleteMessage: () => Promise.resolve(),
  editMessage: (id: string, text: string) =>
    Promise.resolve({
      ...message(id, text, 'u1'),
      edited_at: '2026-11-19T10:05:00.000000Z',
      edits_left: 0,
    }),
}))

// The screens, not the encryption (keys/*.test.ts covers it): messages as they are.
vi.mock('../keys/sealedMessages', async () => {
  const api = await import('../api/messages')
  return {
    channelApi: () => ({
      list: api.listMessages,
      send: api.sendMessage,
      edit: api.editMessage,
      remove: api.deleteMessage,
      markRead: api.markRead,
      react: api.reactToMessage,
      reactors: api.listReactors,
      vote: api.votePoll,
      endPoll: api.endPoll,
      pollVoters: api.listPollVoters,
      pins: api.listPins,
      pin: api.pinMessage,
    }),
    openMessage: (_c: string, m: Message) => Promise.resolve(m),
    openText: (_c: string, _ch: string, n: { text?: string }) => Promise.resolve(n.text ?? null),
    searchTokens: (_c: string, terms: string[]) => Promise.resolve({ 1: terms }),
  }
})

vi.mock('../api/search', () => ({
  // The words arrive as fingerprints; the stand-in above passes them through.
  searchCommunity: (_c: string, _filters: string, tokens: Record<string, string[]>) =>
    Promise.resolve({
      results: [
        {
          // Found by the folded word's fingerprint (the stand-in: the word itself).
          ...message('m9', tokens[1].join() === 'toplanti' ? 'Haber: toplantı yarın' : 'other'),
          channel: { id: T2, name: 'news' },
        },
      ],
      has_more: false,
    }),
  searchConversations: () => Promise.resolve({ results: [], has_more: false }),
}))

/** A fake live connection the test drives by hand. */
function fakeGateway() {
  const state: { listener?: CommunityListener } = {}
  const connect: ConnectCommunity = (_id, listener) => {
    state.listener = listener
    // As the server: a join is followed by the presence list.
    queueMicrotask(() => {
      listener.joined()
      listener.presence([])
    })
    return { setVoiceChannel: () => {}, close: () => {} }
  }
  return { connect, state }
}

const user = { id: 'u1', email: 'b@x', display_name: 'Burak', username: 'burak' }

// The first text channel, as the app opened it before the lobby (ADR 0055).
function renderCommunity(path = `/c/${C}/${T1}`) {
  const gateway = fakeGateway()
  const { unmount } = render(
    <GatewayContext.Provider value={gateway.connect}>
      <AppLayout user={user} path={path} params={new URLSearchParams()} />
    </GatewayContext.Provider>,
  )
  return { ...gateway, unmount }
}

const communityMenu = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Ekip' }))
  return screen.getByRole('dialog', { name: 'Ekip menu' })
}

// The later parts (ADR 0187) are here before any test: reading them takes a while.
beforeAll(fetchTheRest, 60_000)

describe('a community', () => {
  beforeEach(() => {
    role = 'owner'
    newsUnread = 4
    joinError = undefined
    disconnectError = undefined
    sent.length = 0
    extraMembers.length = 0
    renamed.length = 0
    stored.length = 0
    act(closeDialog)
    act(closeSearch)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('opens its lobby without a channel: name, rooms and channels (ADR 0055)', async () => {
    renderCommunity(`/c/${C}`)
    const lobby = await screen.findByRole('heading', { level: 1, name: 'Ekip' })
    expect(lobby).toBeInTheDocument()
    const list = screen.getByRole('list', { name: /Text channels/ })
    expect(within(list).getByRole('link', { name: 'general' })).toHaveAttribute(
      'href',
      `/c/${C}/${T1}`,
    )
    // A channel's card says what waits and its newest message (ADR 0177).
    expect(within(list).getByText('4 unread')).toBeInTheDocument()
    expect(await within(list).findAllByText('hello')).toHaveLength(2)
    // Nobody is in the room: its seats, and Join.
    const rooms = screen.getByRole('heading', { name: 'Voice rooms' }).parentElement!
    expect(within(rooms).getByText('8 empty seats')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lobby' })).toHaveAttribute('aria-current', 'page')
    // No channel is open: no message box.
    expect(screen.queryByRole('textbox', { name: /^Message / })).toBeNull()
    // The members counted in the language's words (ADR 0088).
    expect(screen.getByText(/2 members/)).toBeInTheDocument()
  })

  it('the lobby shows who is in a room, and joins it (ADR 0177)', async () => {
    const { state } = renderCommunity(`/c/${C}`)
    await screen.findByRole('heading', { level: 1, name: 'Ekip' })
    act(() =>
      state.listener!.presence([
        {
          id: 'u2',
          display_name: 'Ayşe',
          voice_channel_id: VOICE,
          avatar: null,
          status: 'online',
          status_text: null,
          status_expires_at: null,
        },
      ]),
    )
    const people = await screen.findByRole('list', { name: 'Talking in General now' })
    expect(within(people).getByText('Ayşe')).toBeInTheDocument()
    expect(screen.getByText(/1 in voice/)).toBeInTheDocument()
    const join = screen.getByRole('button', { name: 'Join General from the lobby' })
    fireEvent.click(join)
    await vi.waitFor(() => expect(join).toBeDisabled())
  })

  it('the lobby says who would talk, and the user says it too (ADR 0178)', async () => {
    const { state } = renderCommunity(`/c/${C}`)
    const strip = await screen.findByRole('region', { name: 'Who is up for a talk' })
    expect(within(strip).getByText('Up for a talk?')).toBeInTheDocument()
    const ayse = {
      id: 'u2',
      display_name: 'Ayşe',
      voice_channel_id: null,
      avatar: null,
      status: 'online' as const,
      status_text: null,
      status_expires_at: null,
      ready_until: '2026-11-19T11:00:00.000Z',
    }
    act(() => state.listener!.presence([ayse]))
    expect(within(strip).getByText('Ayşe is up for a talk')).toBeInTheDocument()
    // Also from any channel: at the Lobby's row.
    expect(screen.getByRole('link', { name: /^Lobby.*Ayşe is up for a talk/ })).toBeInTheDocument()
    expect(within(strip).queryByRole('button', { name: 'Go together' })).toBeNull()

    const me = { ...ayse, id: 'u1', display_name: 'Burak', ready_until: '2026-11-19T11:30:00.000Z' }
    act(() => state.listener!.presence([ayse, me]))
    expect(within(strip).getByText('General is empty. Go in together?')).toBeInTheDocument()
    expect(within(strip).getByRole('button', { name: 'Go together' })).toBeEnabled()

    act(() => state.listener!.presence([me]))
    expect(within(strip).getByText("You're here, waiting")).toBeInTheDocument()
    expect(within(strip).getByRole('button', { name: 'Never mind' })).toBeEnabled()
  })

  it('a live event in a voice channel is joined from its lobby row (ADR 0088)', async () => {
    lobbyEvents = [
      {
        id: 'e1',
        community_id: C,
        title: 'Game night',
        description: null,
        channel_id: VOICE,
        location: null,
        starts_at: '2026-11-19T10:00:00Z',
        ends_at: null,
        end_at: '2026-11-19T12:00:00Z',
        status: 'live',
        interested: [],
        created_by: 'u1',
        recurrence: null,
      },
    ]
    try {
      renderCommunity(`/c/${C}`)
      const planned = await screen.findByRole('list', { name: 'Upcoming events' })
      const join = within(planned).getByRole('button', { name: 'Join Game night in General' })
      fireEvent.click(join)
      await vi.waitFor(() => expect(join).toBeDisabled())
    } finally {
      lobbyEvents = []
    }
  })

  it('the owner runs it from the menu: settings with channels, members, invites, ownership', async () => {
    renderCommunity()
    const menu = await communityMenu()
    expect(within(menu).getByRole('button', { name: /Invite people/ })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: /Delete community/ })).toBeInTheDocument()

    fireEvent.click(within(menu).getByRole('button', { name: /Community settings/ }))
    const settings = await screen.findByRole('dialog', { name: 'Ekip' })
    for (const section of ['Overview', 'Channels', 'Members and roles', 'Invites', 'Ownership'])
      expect(within(settings).getByRole('button', { name: section })).toBeInTheDocument()

    fireEvent.click(within(settings).getByRole('button', { name: 'Channels' }))
    expect(within(settings).getByRole('form', { name: 'New channel' })).toBeInTheDocument()
    fireEvent.click(within(settings).getByRole('button', { name: 'Invites' }))
    expect(await within(settings).findByRole('form', { name: 'New invite' })).toBeInTheDocument()
  })

  it('the owner renames the community from the overview', async () => {
    renderCommunity()
    fireEvent.click(
      within(await communityMenu()).getByRole('button', { name: /Community settings/ }),
    )
    const settings = await screen.findByRole('dialog', { name: 'Ekip' })
    const field = within(settings).getByRole('textbox', { name: 'Community name' })
    const save = within(settings).getByRole('button', { name: 'Save' })
    // Unchanged: nothing to save.
    expect(save).toBeDisabled()
    fireEvent.change(field, { target: { value: '  Yeni Ekip ' } })
    fireEvent.click(save)
    await waitFor(() => expect(renamed).toEqual(['Yeni Ekip']))
  })

  it('a member can only leave; no management anywhere', async () => {
    role = 'member'
    renderCommunity()
    const menu = await communityMenu()
    expect(within(menu).getByRole('button', { name: /Leave community/ })).toBeInTheDocument()
    expect(within(menu).queryByRole('button', { name: /Community settings/ })).toBeNull()
    expect(within(menu).queryByRole('button', { name: /Invite people/ })).toBeNull()
  })

  it('shows the server message when a voice channel is full', async () => {
    joinError = new ApiError('This voice channel is full.', 409)
    renderCommunity()
    fireEvent.click(await screen.findByRole('button', { name: /^Join General/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This voice channel is full.')
  })

  it('shows who is online and who is in each voice channel', async () => {
    const { state } = renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })

    act(() =>
      state.listener!.presence([
        {
          id: 'u1',
          display_name: 'Burak',
          voice_channel_id: null,
          avatar: null,
          status: 'online' as const,
          status_text: null,
          status_expires_at: null,
        },
        {
          id: 'u2',
          display_name: 'Ayşe',
          voice_channel_id: VOICE,
          avatar: null,
          status: 'online' as const,
          status_text: null,
          status_expires_at: null,
        },
      ]),
    )

    expect(screen.getByText('1/8')).toBeInTheDocument()
    expect(
      within(screen.getByRole('list', { name: 'In General' })).getByText('Ayşe'),
    ).toBeInTheDocument()
    const online = screen.getByRole('list', { name: 'Members online' })
    expect(within(online).getByText('Ayşe')).toBeInTheDocument()
    expect(within(online).getByText('Burak')).toBeInTheDocument()
  })

  it('a voice channel’s page shows its room above its chat: people at the table, Join (ADR 0071)', async () => {
    const { state } = renderCommunity(`/c/${C}/${VOICE}`)
    const room = await screen.findByRole('region', { name: 'Room: General' })
    expect(within(room).getByText('Nobody here yet')).toBeInTheDocument()
    act(() =>
      state.listener!.presence([
        {
          id: 'u2',
          display_name: 'Ayşe',
          voice_channel_id: VOICE,
          avatar: null,
          status: 'online' as const,
          status_text: null,
          status_expires_at: null,
        },
      ]),
    )
    expect(within(room).getByText('1 person here')).toBeInTheDocument()
    const cards = within(room).getByRole('list', { name: 'In the room' })
    expect(within(cards).getByText('Ayşe')).toBeInTheDocument()
    // The room's chat is still under it.
    expect(screen.getByRole('textbox', { name: /^Message / })).toBeInTheDocument()
    // Not in the call: joining is under the cards; it folds to its header.
    fireEvent.click(within(room).getByRole('button', { name: 'Join the room' }))
    expect(await within(room).findByRole('button', { name: 'Joining…' })).toBeDisabled()
    fireEvent.click(within(room).getByRole('button', { name: 'Hide the room' }))
    expect(within(room).queryByRole('list', { name: 'In the room' })).toBeNull()
    expect(within(room).getByRole('button', { name: 'Show the room' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('a text channel has no room', async () => {
    renderCommunity()
    await screen.findByRole('textbox', { name: /^Message / })
    expect(screen.queryByRole('region', { name: /^Room:/ })).toBeNull()
  })

  it('opens a person’s volume from their line in a voice channel, not the user’s own', async () => {
    resetPeopleAudioForTests()
    localStorage.removeItem('nosilence.person-audio')
    const { state } = renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })
    const inVoice = (id: string, display_name: string) => ({
      id,
      display_name,
      voice_channel_id: VOICE,
      avatar: null,
      status: 'online' as const,
      status_text: null,
      status_expires_at: null,
    })
    act(() => state.listener!.presence([inVoice('u1', 'Burak'), inVoice('u2', 'Ayşe')]))

    const list = screen.getByRole('list', { name: 'In General' })
    // Only Ayşe's line opens a card (the owner also has a Disconnect button there).
    expect(within(list).getAllByTitle('Volume')).toHaveLength(1)
    fireEvent.click(within(list).getByTitle('Volume'))
    const card = screen.getByRole('dialog', { name: "Ayşe's volume" })
    fireEvent.change(within(card).getByRole('slider'), { target: { value: '150' } })
    expect(within(card).getByText('150%')).toBeInTheDocument()
    expect(personAudio('u2')).toEqual({ volume: 1.5, muted: false })

    fireEvent.click(within(card).getByRole('checkbox', { name: 'Mute for me' }))
    expect(within(list).getByRole('img', { name: 'Muted for you' })).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Reset to 100%' }))
    expect(personAudio('u2')).toEqual({ volume: 1, muted: true })
  })

  it('coming back shows what was there at once, then loads again (ADR 0080)', async () => {
    const first = renderCommunity()
    expect(await screen.findByText('hello')).toBeInTheDocument()
    await screen.findByRole('list', { name: 'Members offline' })
    first.unmount()

    renderCommunity()
    // No skeleton: the channels and the messages are there before any answer.
    expect(screen.getByRole('link', { name: /^#general/ })).toBeInTheDocument()
    expect(screen.getByText('hello')).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading messages…')).toBeNull()
    expect(await screen.findByRole('list', { name: 'Members offline' })).toBeInTheDocument()
  })

  it('shows who has the microphone or the sound off in a voice channel (ADR 0082)', async () => {
    const { state } = renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })
    const inVoice = (id: string, display_name: string, more = {}) => ({
      id,
      display_name,
      voice_channel_id: VOICE,
      avatar: null,
      status: 'online' as const,
      status_text: null,
      status_expires_at: null,
      ...more,
    })
    act(() =>
      state.listener!.presence([
        inVoice('u1', 'Burak'),
        inVoice('u2', 'Ayşe', { muted: true }),
        inVoice('u3', 'Cem', { muted: true, deafened: true }),
      ]),
    )
    const list = screen.getByRole('list', { name: 'In General' })
    const line = (name: string) => within(list).getByText(name).closest('li')!
    expect(within(line('Burak')).queryByRole('img', { name: /off$/ })).toBeNull()
    expect(within(line('Ayşe')).getByRole('img', { name: 'Microphone off' })).toBeInTheDocument()
    // Sound off says it all: no microphone icon next to it.
    expect(within(line('Cem')).getByRole('img', { name: 'Sound off' })).toBeInTheDocument()
    expect(within(line('Cem')).queryByRole('img', { name: 'Microphone off' })).toBeNull()
  })

  it('a moderator can disconnect only people below them; a refusal is a toast (ADR 0079)', async () => {
    role = 'moderator'
    extraMembers.push(
      { user_id: 'u3', display_name: 'Cem', role: 'owner' },
      { user_id: 'u4', display_name: 'Deniz', role: 'moderator' },
    )
    disconnectError = new ApiError('not allowed', 403)
    const { state } = renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })
    const inVoice = (id: string, display_name: string) => ({
      id,
      display_name,
      voice_channel_id: VOICE,
      avatar: null,
      status: 'online' as const,
      status_text: null,
      status_expires_at: null,
    })
    act(() =>
      state.listener!.presence([
        inVoice('u1', 'Burak'),
        inVoice('u2', 'Ayşe'),
        inVoice('u3', 'Cem'),
        inVoice('u4', 'Deniz'),
      ]),
    )
    const list = screen.getByRole('list', { name: 'In General' })
    // Not on the owner's line, another moderator's or the user's own.
    expect(within(list).queryByRole('button', { name: 'Disconnect Cem' })).toBeNull()
    expect(within(list).queryByRole('button', { name: 'Disconnect Deniz' })).toBeNull()
    expect(within(list).queryByRole('button', { name: 'Disconnect Burak' })).toBeNull()
    // A member's line has one; if the server still says no, a toast tells it.
    fireEvent.click(within(list).getByRole('button', { name: 'Disconnect Ayşe' }))
    expect(await screen.findByText("You can't disconnect Ayşe.")).toBeInTheDocument()
    expect(screen.queryByText('not allowed')).toBeNull()
  })

  it('searches the community; the results take the members column’s place (ADR 0025)', async () => {
    renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })
    const box = screen.getByRole('searchbox', { name: 'Search Ekip' })
    fireEvent.change(box, { target: { value: 'toplantı' } })
    fireEvent.submit(box)

    const results = await screen.findByRole('complementary', { name: 'Search results' })
    expect(await within(results).findByText('1 result')).toBeInTheDocument()
    expect(within(results).getByText('#news')).toBeInTheDocument()
    expect(within(results).getByText('toplantı', { selector: 'mark' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Members offline' })).toBeNull()

    fireEvent.click(within(results).getByRole('button', { name: /Haber/ }))
    expect(window.location.pathname + window.location.search).toBe(`/c/${C}/${T2}?m=m9`)

    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('complementary', { name: 'Search results' })).toBeNull()
    expect(await screen.findByRole('list', { name: 'Members offline' })).toBeInTheDocument()
  })

  it('shows LIVE next to someone sharing their screen (ADR 0026)', async () => {
    const { state } = renderCommunity()
    await screen.findByRole('list', { name: 'Members offline' })
    act(() =>
      state.listener!.presence([
        {
          id: 'u2',
          display_name: 'Ayşe',
          voice_channel_id: VOICE,
          screen_sharing: true,
          avatar: null,
          status: 'online' as const,
          status_text: null,
          status_expires_at: null,
        },
      ]),
    )
    // Not in the call: LIVE joins the channel and then shows the stream.
    expect(
      within(screen.getByRole('list', { name: 'In General' })).getByRole('button', {
        name: "Live: join General and watch Ayşe's screen",
      }),
    ).toBeInTheDocument()
  })

  it('shows messages, live updates, and sends with Enter', async () => {
    const { state } = renderCommunity()
    expect(await screen.findByText('hello')).toBeInTheDocument()

    act(() =>
      state.listener!.event({ type: 'message_created', message: message('m333', 'live message') }),
    )
    expect(screen.getByText('live message')).toBeInTheDocument()

    act(() => state.listener!.event({ type: 'message_deleted', id: 'm1', channel_id: T1 }))
    expect(screen.queryByText('hello')).toBeNull()

    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: '  hi there  ' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(await screen.findByText('hi there')).toBeInTheDocument()
    expect(sent).toEqual(['hi there'])
  })

  it('new members and channels appear without a reload', async () => {
    const { state } = renderCommunity()
    await within(await screen.findByRole('list', { name: 'Members offline' })).findByText('Ayşe')

    extraMembers.push({ user_id: 'u3', display_name: 'Cem', role: 'member' })
    act(() => state.listener!.event({ type: 'member_joined', user_id: 'u3', display_name: 'Cem' }))
    expect(
      await within(screen.getByRole('list', { name: 'Members offline' })).findByText('Cem'),
    ).toBeInTheDocument()

    act(() =>
      state.listener!.event({
        type: 'channel_created',
        channel: { id: T3, name: 'duyurular', kind: 'text', capacity: null },
      }),
    )
    expect(screen.getByRole('link', { name: '#duyurular' })).toBeInTheDocument()
  })

  it('a deleted account shows as "Deleted user" at once, or its messages go', async () => {
    const { state } = renderCommunity()
    expect(await screen.findByText('hello')).toBeInTheDocument()

    act(() =>
      state.listener!.event({ type: 'account_deleted', user_id: 'u2', messages_deleted: false }),
    )
    expect(screen.getByText('Deleted user')).toBeInTheDocument()
    expect(screen.getByText('hello')).toBeInTheDocument()

    act(() =>
      state.listener!.event({ type: 'message_created', message: message('m4444', 'mine', 'u1') }),
    )
    act(() =>
      state.listener!.event({ type: 'account_deleted', user_id: 'u1', messages_deleted: true }),
    )
    expect(screen.queryByText('mine')).toBeNull()
    expect(screen.getByText('hello')).toBeInTheDocument()
  })

  it('the channel list shows unread counts and counts new messages elsewhere live', async () => {
    const { state } = renderCommunity()
    expect(await screen.findByRole('link', { name: '#news, 4 unread' })).toBeInTheDocument()

    act(() =>
      state.listener!.event({
        type: 'message_created',
        message: { ...message('m55555', 'news!'), channel_id: T2 },
      }),
    )
    expect(screen.getByRole('link', { name: '#news, 5 unread' })).toBeInTheDocument()
    // The user's own messages elsewhere do not count.
    act(() =>
      state.listener!.event({
        type: 'message_created',
        message: { ...message('m666666', 'mine', 'u1'), channel_id: T2 },
      }),
    )
    expect(screen.getByRole('link', { name: '#news, 5 unread' })).toBeInTheDocument()
  })

  it('counts what came while the connection was away (ADR 0156)', async () => {
    const { state } = renderCommunity()
    expect(await screen.findByRole('link', { name: '#news, 4 unread' })).toBeInTheDocument()
    newsUnread = 6
    act(() => state.listener!.joined())
    expect(await screen.findByRole('link', { name: '#news, 6 unread' })).toBeInTheDocument()
  })

  it("the open channel's mentions do not count; mentions elsewhere arrive live (ADR 0018)", async () => {
    const { state } = renderCommunity()
    expect(await screen.findByRole('link', { name: '#general' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    act(() =>
      state.listener!.event({
        type: 'message_created',
        message: { ...message('m77777', 'hey @me'), channel_id: T2, mentions: ['u1'] },
      }),
    )
    expect(screen.getByRole('link', { name: '#news, 1 mention, 5 unread' })).toBeInTheDocument()
  })

  it('opens the text channel in the address', async () => {
    renderCommunity(`/c/${C}/${T2}`)
    expect(await screen.findByRole('textbox', { name: 'Message #news' })).toBeInTheDocument()
    // The open channel is marked; reading it clears its count.
    expect(screen.getByRole('link', { name: /^#news/ })).toHaveAttribute('aria-current', 'page')
  })

  it('a removed member is told at once which community they are no longer in', async () => {
    const { state } = renderCommunity()
    await screen.findByRole('button', { name: 'Ekip' })

    act(() => state.listener!.removed())
    expect(screen.getByRole('heading', { name: 'You are no longer in Ekip' })).toBeInTheDocument()
    expect(screen.getByText(/You were removed from this community/)).toBeInTheDocument()
  })

  it('edits the user’s own message and shows others’ edits live', async () => {
    const { state } = renderCommunity()
    expect(await screen.findByText('hello')).toBeInTheDocument()
    // Only the author can edit.
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()

    stored.push(message('m4444', 'mine', 'u1'))
    act(() => state.listener!.event({ type: 'message_created', message: stored[0] }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }))
    const box = screen.getByRole('textbox', { name: 'Edit message' })
    fireEvent.change(box, { target: { value: 'mine, fixed' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    stored[0] = {
      ...stored[0],
      text: 'mine, fixed',
      edited_at: '2026-11-19T10:05:00.000000Z',
      edits_left: 0,
    }
    // A reconnect may re-render the list, so wait for the settled state.
    await vi.waitFor(() => {
      expect(screen.getByText('mine, fixed')).toBeInTheDocument()
      expect(screen.getByText('(edited)')).toBeInTheDocument()
    })

    act(() =>
      state.listener!.event({
        type: 'message_updated',
        message: { ...message('m1', 'hello again'), edited_at: '2026-11-19T10:06:00.000000Z' },
      }),
    )
    expect(screen.getByText('hello again')).toBeInTheDocument()
    expect(screen.getAllByText('(edited)')).toHaveLength(2)
    // Three edits used: no more Edit button.
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
  })
})
