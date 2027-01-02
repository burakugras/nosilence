// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChannelsSection } from './ChannelsSection'

const calls: string[] = []
let answer = () => {}
vi.mock('../api/communities', () => ({
  createCategory: () => Promise.resolve(),
  deleteCategory: (id: string) => Promise.resolve(calls.push(`delete-category:${id}`)),
  deleteChannel: (id: string) => Promise.resolve(calls.push(`delete:${id}`)),
  renameCategory: (id: string, name: string) =>
    Promise.resolve(calls.push(`category:${id}:${name}`)),
  renameChannel: (id: string, name: string) => {
    calls.push(`channel:${id}:${name}`)
    return name === 'refused' ? Promise.reject(new Error('down')) : Promise.resolve()
  },
  setLayout: (_id: string, layout: { channels: { id: string }[] }) => {
    calls.push(`layout:${layout.channels.map((c) => c.id).join()}`)
    return new Promise<void>((done) => (answer = done))
  },
  setAnnouncement: (id: string, on: boolean) => Promise.resolve(calls.push(`announce:${id}:${on}`)),
}))
vi.mock('./CreateChannelForm', () => ({ CreateChannelForm: () => null }))
vi.mock('./communityContext', () => ({
  useCommunity: () => ({
    community: { id: 'k1', name: 'Agalar' },
    categories: [{ id: 'g1', name: 'Oyun' }],
    channels: [
      { id: 'c1', name: 'oyun-sohbet', kind: 'text', capacity: null, category_id: 'g1' },
      {
        id: 'c3',
        name: 'duyurular',
        kind: 'text',
        capacity: null,
        category_id: 'g1',
        announcement: true,
      },
      { id: 'c2', name: 'Oyun Odası', kind: 'voice', capacity: 8, category_id: 'g1' },
    ],
    reload: () => 1,
    shown: 0,
  }),
}))

describe('ChannelsSection (ADR 0097)', () => {
  beforeEach(() => {
    calls.length = 0
  })

  it('renames a channel in its row: Enter saves, no browser prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    render(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Rename oyun-sohbet' }))

    const field = screen.getByRole('textbox', { name: 'Rename oyun-sohbet' })
    expect(field).toHaveValue('oyun-sohbet')
    expect(field).toHaveFocus()
    // The row's other tools wait while the name is edited.
    expect(screen.queryByRole('button', { name: 'Delete oyun-sohbet' })).toBeNull()

    fireEvent.change(field, { target: { value: '  game-chat ' } })
    fireEvent.submit(field)
    await vi.waitFor(() => expect(calls).toEqual(['channel:c1:game-chat']))
    await vi.waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Rename oyun-sohbet' })).toBeNull(),
    )
    expect(prompt).not.toHaveBeenCalled()
  })

  it('keeps a name that could not be saved, to send again (ADR 0216)', async () => {
    render(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Rename oyun-sohbet' }))
    const field = screen.getByRole('textbox', { name: 'Rename oyun-sohbet' })
    fireEvent.change(field, { target: { value: 'refused' } })
    fireEvent.submit(field)
    expect(await screen.findByText('Could not rename the channel.')).toBeInTheDocument()
    expect(field).toHaveValue('refused')
    fireEvent.change(field, { target: { value: 'better' } })
    fireEvent.submit(field)
    await vi.waitFor(() => expect(field).not.toBeInTheDocument())
    expect(calls).toEqual(['channel:c1:refused', 'channel:c1:better'])
    expect(screen.queryByText('Could not rename the channel.')).toBeNull()
  })

  it('switches a text channel to an announcement channel and back (ADR 0131)', async () => {
    render(<ChannelsSection />)
    const plain = screen.getByRole('button', {
      name: 'Announcement channel: only moderators write in oyun-sohbet',
    })
    const news = screen.getByRole('button', {
      name: 'Announcement channel: only moderators write in duyurular',
    })
    expect(plain).toHaveAttribute('aria-pressed', 'false')
    expect(news).toHaveAttribute('aria-pressed', 'true')
    // Voice channels have no such switch.
    expect(screen.queryByRole('button', { name: /only moderators write in Oyun Odası/ })).toBeNull()

    fireEvent.click(plain)
    fireEvent.click(news)
    await vi.waitFor(() => expect(calls).toEqual(['announce:c1:true', 'announce:c3:false']))
  })

  it('an empty category name is said under its field, which takes the focus', () => {
    render(<ChannelsSection />)
    const name = screen.getByRole('textbox', { name: 'New category name' })
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Type a name for the category.')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('Type a name for the category.')
    expect(name).toHaveFocus()
    // Typing takes the problem away.
    fireEvent.change(name, { target: { value: 'Müzik' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(name).not.toHaveAttribute('aria-invalid')
  })

  it('sends one change after the other, each from the order before it (ADR 0155, 0156)', async () => {
    const { rerender } = render(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Move oyun-sohbet down' }))
    // The answer to an earlier change (new lists, the old order) comes
    // meanwhile: the order just chosen stays.
    rerender(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Move Oyun Odası up' }))
    await vi.waitFor(() => expect(calls).toEqual(['layout:c3,c1,c2']))
    // The second waits for the first's answer.
    await new Promise((r) => setTimeout(r, 20))
    expect(calls).toHaveLength(1)
    answer()
    await vi.waitFor(() => expect(calls).toEqual(['layout:c3,c1,c2', 'layout:c3,c2,c1']))
    answer()
  })

  it("Escape puts a category's name back and saves nothing", () => {
    render(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Rename Oyun' }))
    const field = screen.getByRole('textbox', { name: 'Rename Oyun' })
    fireEvent.change(field, { target: { value: 'Game' } })
    fireEvent.keyDown(field, { key: 'Escape' })

    expect(screen.queryByRole('textbox', { name: 'Rename Oyun' })).toBeNull()
    expect(screen.getByText('Oyun', { selector: 'strong' })).toBeInTheDocument()
    expect(calls).toEqual([])
  })

  it("a delete asks in the app's own dialog; Cancel keeps the channel", async () => {
    render(<ChannelsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Oyun Odası' }))
    const dialog = await screen.findByRole('alertdialog', {
      name: /Delete the channel "Oyun Odası"/,
    })
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Delete Oyun Odası' }))
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    )
    await vi.waitFor(() => expect(calls).toEqual(['delete:c2']))
  })
})
