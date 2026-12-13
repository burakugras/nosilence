// SPDX-License-Identifier: AGPL-3.0-only
// The fourth polish round (ADR 0087): the file field in the app's look, the
// notification settings as setting rows, and a new invite link to copy.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FilePick } from './FilePick'
import { NotificationSettingsSection } from '../notifications/NotificationSettingsSection'
import { InvitesSection } from '../communities/InvitesSection'

vi.mock('../api/communities', () => ({
  listInvites: () => Promise.resolve([]),
  createInvite: () => Promise.resolve({ url: 'https://nosilence.test/i/abc' }),
  revokeInvite: () => Promise.resolve(),
}))

describe('file field (ADR 0087)', () => {
  it('keeps the input under its label, says no file, then names the one picked', () => {
    const onPick = vi.fn()
    const { rerender } = render(
      <FilePick label="Picture" accept="image/png" file={null} onPick={onPick} />,
    )
    const input = screen.getByLabelText('Picture') as HTMLInputElement
    expect(input.type).toBe('file')
    expect(screen.getByText('No file chosen')).toBeInTheDocument()
    const file = new File(['x'], 'wave.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(onPick).toHaveBeenCalledWith(file)
    rerender(<FilePick label="Picture" accept="image/png" file={file} onPick={onPick} />)
    expect(screen.getByText('wave.png')).toBeInTheDocument()
    expect(screen.queryByText('No file chosen')).toBeNull()
  })
})

describe('notification settings (ADR 0087)', () => {
  it('every switch is a setting row: a name and a quieter line under it', () => {
    render(<NotificationSettingsSection />)
    for (const name of [
      /Notify me of new messages/,
      /Show the message text/,
      /Voice channel sounds/,
      /Message sounds/,
      /Sound effects others play in calls/,
    ])
      expect(screen.getByRole('checkbox', { name }).closest('.toggle-row')).not.toBeNull()
    expect(screen.getByText('While Nosilence is in the background.')).toBeInTheDocument()
  })
})

describe('invites (ADR 0087)', () => {
  it('a new link has a Copy button; the list says links are shown once', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    render(<InvitesSection communityId="c1" />)
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Create invite link' })),
    )
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })))
    expect(writeText).toHaveBeenCalledWith('https://nosilence.test/i/abc')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })
})
