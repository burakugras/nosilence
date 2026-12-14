// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountPage } from './AccountPage'

const deleted: unknown[] = []
vi.mock('../api/account', () => ({
  deletionPreview: () =>
    Promise.resolve({
      owned_communities: [{ id: 'c1', name: 'Ekip', member_count: 3 }],
      needs_password: true,
    }),
  deleteAccount: (body: unknown) => {
    deleted.push(body)
    return Promise.resolve()
  },
  downloadMyData: () => Promise.resolve(),
}))
// The login key derived from the password (ADR 0029), without the real Argon2.
vi.mock('../keys/passwordKeys', () => ({
  passwordKeys: (password: string, salt: string) =>
    Promise.resolve({ login: 'key(' + password + ', ' + salt + ')' }),
}))
vi.mock('../api/communities', () => ({
  listMembers: () =>
    Promise.resolve([
      { user_id: 'u1', display_name: 'Burak', role: 'owner' },
      { user_id: 'u2', display_name: 'Ayşe', role: 'moderator' },
      { user_id: 'u3', display_name: 'Cem', role: 'member' },
    ]),
}))

const user = {
  id: 'u1',
  email: 'burak@example.com',
  display_name: 'Burak',
  key_salt: 'c2FsdA==',
}

/** Says yes in the app's confirm dialog (ADR 0097). */
const confirmWith = async (action: string) =>
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }),
  )

describe('AccountPage', () => {
  beforeEach(() => {
    deleted.length = 0
  })

  it('warns about owned communities and keeps messages unless asked', async () => {
    const onDeleted = vi.fn()
    render(<AccountPage user={user} onDeleted={onDeleted} />)

    expect(await screen.findByText(/Ekip/)).toBeInTheDocument()
    expect(screen.getByText(/shown as from "Deleted user"/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).not.toBeChecked()

    fireEvent.change(screen.getByLabelText('Type your email to confirm'), {
      target: { value: 'BURAK@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    await confirmWith('Delete account')

    await vi.waitFor(() => expect(onDeleted).toHaveBeenCalled())
    expect(deleted).toEqual([
      {
        confirm_email: 'BURAK@example.com',
        password: 'key(secret, c2FsdA==)',
        delete_messages: false,
        hand_over: {},
      },
    ])
  })

  it('offers an owned community to the chosen members, in order', async () => {
    render(<AccountPage user={user} onDeleted={() => {}} />)
    const first = await screen.findByRole('combobox', { name: 'Choice 1 for this community' })
    // The user is not offered their own community.
    expect(screen.queryAllByRole('option', { name: 'Burak' })).toHaveLength(0)
    fireEvent.change(first, { target: { value: 'u3' } })
    const second = screen.getByRole('combobox', { name: 'Choice 2 for this community' })
    // Cem is already the first choice.
    expect(within(second).queryByRole('option', { name: 'Cem' })).toBeNull()
    fireEvent.change(second, { target: { value: 'u2' } })
    // The choices say what will happen (ADR 0095).
    expect(screen.getByText('Offered in this order: Cem → Ayşe.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Type your email to confirm'), {
      target: { value: 'burak@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    await confirmWith('Delete account')

    await vi.waitFor(() => expect(deleted).toHaveLength(1))
    expect(deleted[0]).toMatchObject({ hand_over: { c1: ['u3', 'u2'] } })
  })

  it('asks for the exact email before deleting', async () => {
    render(<AccountPage user={user} onDeleted={() => {}} />)
    await screen.findByText(/Ekip/)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(
      screen.getByText('Your messages will be removed everywhere.', { exact: false }),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Type your email to confirm'), {
      target: { value: 'someone@else.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(await screen.findByText('Type your email address exactly.')).toBeInTheDocument()
    expect(deleted).toEqual([])
  })
})
