// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { OnlineMember } from '../gateway/types'
import { resetScreenShare, setScreenShareHandler, useScreenShare } from './screenShare'
import { VoiceCards } from './VoiceCards'
import { renderHook } from '@testing-library/react'

const person = (id: string, display_name: string, screen_sharing = false): OnlineMember => ({
  id,
  display_name,
  voice_channel_id: 'v1',
  screen_sharing,
  avatar: null,
  status: 'online',
  status_text: null,
  status_expires_at: null,
})

afterEach(() => act(resetScreenShare))

describe('the people in the call as cards (ADR 0026)', () => {
  it('shows who speaks and who is live, with Watch stream on the card', () => {
    setScreenShareHandler(undefined)
    const { result } = renderHook(() => useScreenShare())
    render(
      <VoiceCards
        people={[person('me', 'Burak'), person('a', 'Ayşe', true)]}
        speaking={['me']}
        currentUserId="me"
      />,
    )
    const cards = within(screen.getByRole('list', { name: 'In the call' })).getAllByRole('listitem')
    // The one sharing comes first.
    expect(cards[0]).toHaveTextContent('LIVE')
    expect(cards[1]).toHaveClass('speaking')
    expect(cards[1]).toHaveTextContent('(you)')

    expect(cards[0]).toHaveTextContent('No one is watching yet')
    fireEvent.click(screen.getByRole('button', { name: "Watch Ayşe's stream" }))
    expect(result.current.watching).toBe('a')
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }))
    expect(result.current.watching).toBeNull()
  })

  it('around a table: each seat placed on the ellipse; no Watch stream outside the call (ADR 0071)', () => {
    render(
      <VoiceCards
        people={[person('a', 'Ayşe', true), person('b', 'Bora'), person('c', 'Cem')]}
        speaking={[]}
        currentUserId="me"
        table
        inCall={false}
      />,
    )
    const seats = within(screen.getByRole('list', { name: 'Around the table' })).getAllByRole(
      'listitem',
    )
    const places = seats.map((s) => `${s.style.left} ${s.style.top}`)
    expect(new Set(places).size).toBe(3)
    expect(screen.getByText('LIVE')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "Watch Ayşe's stream" })).toBeNull()
  })

  it('shows how many watch a stream, and who', () => {
    const viewer = { ...person('b', 'Cem'), watching: 'a' }
    render(
      <VoiceCards
        people={[person('a', 'Ayşe', true), viewer, person('me', 'Burak')]}
        speaking={[]}
        currentUserId="me"
      />,
    )
    expect(screen.getByText('Watching: Cem')).toBeInTheDocument()
  })
})
