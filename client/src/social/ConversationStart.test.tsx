// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import { ConversationStart } from './ConversationStart'

const person = (id: string, display_name: string, username?: string) => ({
  id,
  display_name,
  username,
})

describe('the start of a conversation', () => {
  it('a direct one: the other person, their @username, and who can read it', () => {
    const conversation = {
      id: 'c1',
      kind: 'direct',
      members: [person('me', 'Burak', 'burak'), person('u2', 'Ayşe', 'ayse')],
    } as unknown as ConversationSummary
    render(<ConversationStart conversation={conversation} title="Ayşe" currentUserId="me" />)
    expect(screen.getByRole('heading', { name: 'Ayşe' })).toBeInTheDocument()
    expect(screen.getByText('@ayse')).toBeInTheDocument()
    expect(
      screen.getByText('This is the start of your conversation with Ayşe.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/end-to-end encrypted/)).toBeInTheDocument()
  })

  it('a group: its name and the others in it, not the user', () => {
    const conversation = {
      id: 'g1',
      kind: 'group',
      name: 'Weekend',
      members: [person('me', 'Burak'), person('u2', 'Ayşe'), person('u3', 'Cem')],
    } as unknown as ConversationSummary
    const { container } = render(
      <ConversationStart conversation={conversation} title="Weekend" currentUserId="me" />,
    )
    expect(screen.getByRole('heading', { name: 'Weekend' })).toBeInTheDocument()
    expect(screen.getByText('This is the start of the group, with Ayşe, Cem.')).toBeInTheDocument()
    expect(container.querySelectorAll('.start-faces .avatar')).toHaveLength(2)
  })
})
