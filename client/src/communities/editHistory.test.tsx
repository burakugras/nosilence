// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { EditHistory } from './EditHistory'

const message = (over: Partial<Message> = {}) =>
  ({
    id: 'm1',
    channel_id: 'ch',
    text: 'fourth',
    inserted_at: '2026-12-24T09:00:00Z',
    edited_at: '2026-12-24T09:30:00Z',
    edits_left: 0,
    ...over,
  }) as Message

const version = (text: string | null, written: string, replaced: string) => ({
  text,
  written_at: `2026-12-24T${written}:00Z`,
  replaced_at: `2026-12-24T${replaced}:00Z`,
})

describe('edit history (ADR 0122)', () => {
  it('shows now, then each earlier version, newest first', async () => {
    const load = vi.fn(async () => [
      version('first', '09:00', '09:10'),
      version('second', '09:10', '09:20'),
      version(null, '09:20', '09:30'),
    ])
    render(<EditHistory message={message()} load={load} shownTo="moderators" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    const items = await screen.findAllByRole('listitem')
    expect(load).toHaveBeenCalledWith('m1')
    expect(items.map((i) => i.querySelector('.edit-history-text')?.textContent)).toEqual([
      'fourth',
      'This version cannot be opened on this device.',
      'second',
      'first',
    ])
    expect(items[0]).toHaveTextContent(/^Current·/)
    expect(screen.getByText(/the author and the moderators/)).toBeInTheDocument()
    expect(screen.queryByText(/were not kept/)).toBeNull()
  })

  it('says when edits from before the history were not kept', async () => {
    render(
      <EditHistory
        message={message({ edits_left: 1 })}
        load={async () => [version('only one kept', '09:00', '09:30')]}
        shownTo="author"
      />,
    )
    expect(await screen.findByText(/were not kept/)).toBeInTheDocument()
    expect(screen.getByText('Only you see earlier versions.')).toBeInTheDocument()
  })

  it('says when it could not load', async () => {
    render(
      <EditHistory
        message={message()}
        load={() => Promise.reject(new Error('offline'))}
        shownTo="author"
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the edit history.')
  })
})
