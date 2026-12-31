// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InviteDialog } from './InviteDialog'
import { forgetMadeInvites } from './inviteLinks'

const made: unknown[] = []
const revoked = new Set<string>()
vi.mock('../api/communities', () => ({
  createInvite: (id: string, options: unknown) => {
    made.push([id, options])
    return Promise.resolve({
      invite: { id: `t${made.length}` },
      url: `https://nosilence.test/invite#t${made.length}`,
    })
  },
  listInvites: () =>
    Promise.resolve(made.map((_, i) => ({ id: `t${i + 1}` })).filter((i) => !revoked.has(i.id))),
}))
vi.mock('./communityContext', () => ({
  useCommunity: () => ({ community: { id: 'k1', name: 'Agalar' } }),
}))

// The friends have tests of their own.
vi.mock('./InviteFriends', () => ({ InviteFriends: () => null }))

describe('InviteDialog (ADR 0099)', () => {
  beforeEach(() => {
    made.length = 0
    revoked.clear()
    forgetMadeInvites()
  })

  it('opens with a link ready to copy, and shows the same one when opened again', async () => {
    const { unmount } = render(<InviteDialog />)
    const dialog = screen.getByRole('dialog', { name: 'Invite people to Agalar' })
    const field = within(dialog).getByRole('textbox', { name: 'Invite link' })
    await vi.waitFor(() => expect(field).toHaveValue('https://nosilence.test/invite#t1'))
    expect(made).toEqual([['k1', { expires_in_hours: 168, max_uses: 5 }]])
    expect(within(dialog).getByRole('status')).toHaveTextContent('Lasts 7 days, 5 uses.')

    unmount()
    render(<InviteDialog />)
    expect(await screen.findByDisplayValue('https://nosilence.test/invite#t1')).toBeInTheDocument()
    expect(made).toHaveLength(1)
  })

  it('makes a new link when the kept one was revoked or used up (ADR 0179)', async () => {
    const { unmount } = render(<InviteDialog />)
    await screen.findByDisplayValue('https://nosilence.test/invite#t1')
    unmount()
    revoked.add('t1')
    render(<InviteDialog />)
    expect(await screen.findByDisplayValue('https://nosilence.test/invite#t2')).toBeInTheDocument()
    expect(made).toHaveLength(2)
  })

  it('"Change" makes a new link with the chosen terms', async () => {
    render(<InviteDialog />)
    await screen.findByDisplayValue('https://nosilence.test/invite#t1')
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Expires after' }), {
      target: { value: '24' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Can be used' }), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Make a new link' }))
    expect(await screen.findByDisplayValue('https://nosilence.test/invite#t2')).toBeInTheDocument()
    expect(made[1]).toEqual(['k1', { expires_in_hours: 24, max_uses: null }])
    expect(screen.getByRole('status')).toHaveTextContent('Lasts 1 day, any number of uses.')
    expect(screen.queryByRole('button', { name: 'Make a new link' })).toBeNull()
  })
})
