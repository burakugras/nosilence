// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import { SearchBox } from './SearchBox'
import { SearchPanel } from './SearchPanel'
import type { Hit, SearchSource } from './sources'
import { fold, highlight, searchTerms } from './terms'

const hit = (id: string, text: string): Hit => ({
  id,
  text,
  author: { id: 'a', display_name: 'Ayşe' },
  inserted_at: '2026-11-29T10:00:00Z',
  place: '#general',
  href: `/c/c1/t1?m=${id}`,
})

afterEach(() => window.history.replaceState(null, '', '/'))

describe('search words (ADR 0025)', () => {
  it('fold Turkish letters as the server does and leave the filters out', () => {
    expect(fold('İSTANBUL Işık Kişi Çağrı')).toBe('istanbul isik kisi cagri')
    expect(searchTerms('Kişi from:@ayse in:#genel toplantı, kişi')).toEqual(['kisi', 'toplanti'])
  })

  it('mark the words that start with a searched word', () => {
    expect(highlight('Toplantıya geliyorum!', ['toplanti'])).toEqual([
      { text: 'Toplantıya', mark: true },
      { text: ' ', mark: false },
      { text: 'geliyorum', mark: false },
      { text: '!', mark: false },
    ])
  })
})

describe('the results panel', () => {
  it('shows the results newest first with the words marked, and more on request', async () => {
    const source = vi.fn<SearchSource>((_q, before) =>
      Promise.resolve(
        before
          ? { hits: [hit('m1', 'eski toplantı')], next: null }
          : { hits: [hit('m3', 'Toplantı saat 9'), hit('m2', 'yarın toplantıya')], next: 'mark' },
      ),
    )
    render(<SearchPanel source={source} query="toplanti" run={1} tip="tip" />)
    expect(await screen.findByText('2+ results')).toBeInTheDocument()
    expect(screen.getAllByText(/^Toplantı$|^toplantıya$/, { selector: 'mark' })).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('3 results')).toBeInTheDocument()
    expect(source).toHaveBeenLastCalledWith('toplanti', 'mark')

    fireEvent.click(screen.getByRole('button', { name: /saat 9/ }))
    expect(window.location.pathname + window.location.search).toBe('/c/c1/t1?m=m3')
  })

  it('shows the shape of the results while searching, then marks the one opened (ADR 0116)', async () => {
    let answer: (page: { hits: Hit[]; next: string | null }) => void = () => {}
    const source = vi.fn<SearchSource>(() => new Promise((resolve) => (answer = resolve)))
    const { container } = render(<SearchPanel source={source} query="toplanti" run={1} tip="tip" />)
    expect(screen.getByRole('status')).toHaveTextContent('Searching…')
    expect(container.querySelector('.search-skeleton')).not.toBeNull()

    answer({ hits: [hit('m3', 'Toplantı saat 9'), hit('m2', 'yarın toplantıya')], next: null })
    expect(await screen.findByText('2 results')).toBeInTheDocument()
    expect(container.querySelector('.search-skeleton')).toBeNull()
    const second = screen.getByRole('button', { name: /yarın/ })
    expect(second).not.toHaveAttribute('aria-current')
    fireEvent.click(second)
    expect(second).toHaveAttribute('aria-current', 'true')
    expect(second).toHaveClass('open')
    expect(screen.getByRole('button', { name: /saat 9/ })).not.toHaveAttribute('aria-current')
  })

  it('with nothing yet but more to look through, it can be asked on (ADR 0214)', async () => {
    const source = vi.fn<SearchSource>((_q, before) =>
      Promise.resolve(
        before ? { hits: [hit('m1', 'toplantı')], next: null } : { hits: [], next: 'mark' },
      ),
    )
    render(<SearchPanel source={source} query="toplanti" run={1} tip="tip" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(screen.queryByText(/No messages found/)).toBeNull()
  })

  it('says when nothing is found, and what to try', async () => {
    render(
      <SearchPanel
        source={() => Promise.resolve({ hits: [], next: null })}
        query="xyz"
        run={1}
        tip="Try from:@username."
      />,
    )
    expect(await screen.findByText(/No messages found for “xyz”/)).toBeInTheDocument()
    expect(screen.getByText('Try from:@username.')).toBeInTheDocument()
  })
})

describe('opening a result in its channel', () => {
  it('opens an old message with its surroundings, however far back; then back to the present', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    window.history.replaceState(null, '', '/c/c1/t1?m=old')
    const at = (id: string, seq: number): Message => ({
      id,
      seq,
      channel_id: 't1',
      text: id,
      author: { id: 'a', display_name: 'Ayşe' },
      inserted_at: `2026-11-29T10:00:${String(seq).padStart(2, '0')}Z`,
    })
    // The latest page, and the page around the old message (ADR 0025 amendment).
    const list = vi.fn((_id: string, cursor?: { around?: string }) =>
      Promise.resolve(
        cursor?.around
          ? { messages: [at('old', 1), at('after old', 2)], has_more: false, has_newer: true }
          : { messages: [at('new', 59)], has_more: true, read: null },
      ),
    )
    const api = {
      list,
      send: vi.fn(),
      edit: vi.fn(),
      remove: vi.fn(),
      markRead: vi.fn(() => Promise.resolve()),
      react: vi.fn(),
      reactors: vi.fn(),
      pins: vi.fn(() => Promise.resolve([])),
      pin: vi.fn(),
    } as unknown as MessageApi
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api}
        currentUserId="me"
        canDeleteAny={false}
        live={{ generation: 1, subscribe: () => () => {} }}
        focusId="old"
      />,
    )
    await waitFor(() => expect(list).toHaveBeenCalledWith('t1', { around: 'old' }))
    const messages = await screen.findByRole('list', { name: 'Messages' })
    await waitFor(() =>
      expect(within(messages).getByText('old').closest('li')).toHaveAttribute('data-lit'),
    )
    // Taken out of the address, so the same result opens again.
    await waitFor(() => expect(window.location.search).toBe(''))

    // An older part is shown: newer ones load on request, or the present returns.
    expect(screen.getByRole('button', { name: 'Load newer messages' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Jump to present/ }))
    expect(await within(messages).findByText('new')).toBeInTheDocument()
    expect(within(messages).queryByText('old')).toBeNull()
    expect(screen.queryByRole('button', { name: /Jump to present/ })).toBeNull()
  })
})

describe('the search field (ADR 0116)', () => {
  it('offers its filters while empty and focused; a click or the keyboard writes one in', () => {
    render(<SearchBox scope={{ kind: 'community', id: 'c1' }} label="Search Ekip" />)
    const box = screen.getByRole('searchbox', { name: 'Search Ekip' })
    expect(screen.queryByRole('group', { name: 'Search filters' })).toBeNull()

    fireEvent.focus(box)
    const hints = screen.getByRole('group', { name: 'Search filters' })
    expect(box).toHaveAttribute('aria-describedby', hints.id)
    fireEvent.click(within(hints).getByRole('button', { name: /in:#/ }))
    expect(box).toHaveValue('in:#')
    expect(screen.queryByRole('group', { name: 'Search filters' })).toBeNull()

    fireEvent.change(box, { target: { value: '' } })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    const from = screen.getByRole('button', { name: /from:@/ })
    expect(from).toHaveFocus()
    fireEvent.keyDown(from, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: /in:#/ })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })
    expect(box).toHaveFocus()
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.click(document.activeElement as Element)
    expect(box).toHaveValue('from:@')
  })

  it('offers no channel filter in conversations', () => {
    render(<SearchBox scope={{ kind: 'conversations' }} label="Search messages" />)
    fireEvent.focus(screen.getByRole('searchbox'))
    const hints = screen.getByRole('group', { name: 'Search filters' })
    expect(within(hints).getAllByRole('button')).toHaveLength(1)
  })
})
