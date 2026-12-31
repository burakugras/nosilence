// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import { getControls, resetControlsForTests } from '../voice/callState'
import { setShortcutsOpen } from './helpStore'
import { ariaKeys, KEYS, keyLabels, pressed, withKeys } from './keys'
import { nextUnread, stepThrough } from './navigation'
import { ShortcutsDialog } from './ShortcutsDialog'
import { isSwitcherKey } from '../switcher/switcherStore'
import { useAppShortcuts } from './useAppShortcuts'

const key = (init: Partial<KeyboardEventInit> & { key: string }) =>
  new KeyboardEvent('keydown', init)

describe('keys', () => {
  it('match exactly, with no other modifier held', () => {
    expect(pressed(key({ key: 'M', ctrlKey: true, shiftKey: true }), KEYS.mute)).toBe(true)
    expect(pressed(key({ key: 'm', ctrlKey: true }), KEYS.mute)).toBe(false)
    expect(pressed(key({ key: 'm', ctrlKey: true, shiftKey: true, altKey: true }), KEYS.mute)).toBe(
      false,
    )
    expect(pressed(key({ key: 'ArrowDown', altKey: true }), KEYS.nextChannel)).toBe(true)
    expect(pressed(key({ key: 'ArrowDown', altKey: true, ctrlKey: true }), KEYS.nextChannel)).toBe(
      false,
    )
    expect(
      pressed(key({ key: 'ArrowDown', altKey: true, ctrlKey: true }), KEYS.nextCommunity),
    ).toBe(true)
  })

  it('are none when a browser fills in a saved name: its "keydown" has no key', () => {
    const filled = new Event('keydown') as KeyboardEvent
    expect(filled.key).toBeUndefined()
    expect(pressed(filled, KEYS.mute)).toBe(false)
    expect(isSwitcherKey(Object.assign(filled, { ctrlKey: true }))).toBe(false)
  })

  it('are shown as labels, in tooltips and for assistive technology', () => {
    expect(keyLabels(KEYS.nextUnread)).toEqual(['Alt', 'Shift', '↓'])
    expect(withKeys('Mute', KEYS.mute)).toBe('Mute (Ctrl+Shift+M)')
    expect(ariaKeys(KEYS.deafen)).toBe('Control+Shift+D')
  })
})

describe('moving around', () => {
  const ids = ['a', 'b', 'c', 'd']

  it('steps through a list, going round at the ends', () => {
    expect(stepThrough(ids, 'b', 1)).toBe('c')
    expect(stepThrough(ids, 'd', 1)).toBe('a')
    expect(stepThrough(ids, 'a', -1)).toBe('d')
    expect(stepThrough(ids, undefined, 1)).toBe('a')
    expect(stepThrough(ids, undefined, -1)).toBe('d')
    expect(stepThrough([], 'a', 1)).toBeUndefined()
  })

  it('finds the next one with something unread, never the current one', () => {
    const unread = (id: string) => id === 'a' || id === 'c'
    expect(nextUnread(ids, 'c', unread, 1)).toBe('a')
    expect(nextUnread(ids, 'a', unread, 1)).toBe('c')
    expect(nextUnread(ids, 'b', unread, -1)).toBe('a')
    expect(nextUnread(ids, undefined, unread, -1)).toBe('c')
    expect(nextUnread(ids, 'a', (id) => id === 'a', 1)).toBeUndefined()
  })
})

function Shortcuts() {
  useAppShortcuts('/')
  return <ShortcutsDialog />
}

afterEach(() => {
  resetControlsForTests()
  setShortcutsOpen(false)
})

describe('shortcuts anywhere', () => {
  it('mute, deafen and show the help', () => {
    render(<Shortcuts />)
    fireEvent.keyDown(document, { key: 'M', ctrlKey: true, shiftKey: true })
    expect(getControls()).toEqual({ muted: true, deafened: false, away: false })
    fireEvent.keyDown(document, { key: 'D', ctrlKey: true, shiftKey: true })
    expect(getControls()).toEqual({ muted: true, deafened: true, away: false })

    fireEvent.keyDown(document, { key: '/', ctrlKey: true })
    const help = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    expect(help).toHaveTextContent('Mark the channel read')
    expect(help).toHaveTextContent('Previous or next unread channel')
  })
})

const message = (id: string, text: string, author: string): Message =>
  ({
    id,
    channel_id: 't1',
    text,
    seq: Number(id.slice(1)),
    author: { id: author, display_name: author },
    inserted_at: new Date().toISOString(),
  }) as Message

function api(messages: Message[]): MessageApi {
  const ok = () => Promise.resolve()
  return {
    list: () => Promise.resolve({ messages, has_more: false, read: null }),
    send: vi.fn(),
    edit: vi.fn(),
    remove: ok,
    markRead: ok,
    react: ok,
    reactors: () => Promise.resolve({ names: [], total: 0 }),
    vote: ok,
    endPoll: ok,
    pollVoters: () => Promise.resolve({ names: [], total: 0 }),
    pins: () => Promise.resolve([]),
    pin: ok,
  } as unknown as MessageApi
}

describe('shortcuts in a channel', () => {
  const live = { generation: 1, subscribe: () => () => {} }

  it('Up in an empty box edits the last message of mine', async () => {
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([
          message('m1', 'my first', 'u1'),
          message('m2', 'my latest', 'u1'),
          message('m3', 'theirs', 'u2'),
        ])}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
      />,
    )
    await screen.findByText('theirs')
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveValue('my latest')
  })

  it('Up with something written moves the caret, as usual', async () => {
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([message('m1', 'mine', 'u1')])}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
      />,
    )
    await screen.findByText('mine')
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'draft' } })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).toBeNull()
  })

  it('typing with nothing focused starts a message', async () => {
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([])}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
      />,
    )
    await screen.findByText(/No messages yet/)
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    act(() => box.blur())
    fireEvent.keyDown(document.body, { key: 'h' })
    expect(document.activeElement).toBe(box)
    // Shortcuts with a modifier are left alone.
    act(() => box.blur())
    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true })
    expect(document.activeElement).not.toBe(box)
  })
})
