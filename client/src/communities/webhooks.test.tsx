// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Webhook } from '../api/webhooks'
import { WebhookCard, WebhookTag } from './WebhookPost'
import { WebhooksSection } from './WebhooksSection'

const calls: string[] = []
const opened: string[] = []

vi.mock('../platform', async (original) => ({
  ...(await original<typeof import('../platform')>()),
  openLink: (url: string) => opened.push(url),
}))
let hooks: Webhook[] = []
const hook = (id: string, name: string): Webhook => ({
  id,
  channel_id: 'c1',
  name,
  avatar: null,
  created_at: '2026-12-24T10:00:00Z',
  last_used_at: null,
})

vi.mock('../api/webhooks', () => ({
  listWebhooks: (channel: string) => {
    calls.push(`list:${channel}`)
    return Promise.resolve(hooks)
  },
  createWebhook: (channel: string, name: string) => {
    calls.push(`create:${channel}:${name}`)
    hooks = [...hooks, hook('w1', name)]
    return Promise.resolve({
      webhook: hooks.at(-1),
      url: 'https://chat.example/api/hooks/w1/first',
    })
  },
  renewWebhook: (id: string) => {
    calls.push(`renew:${id}`)
    return Promise.resolve({ webhook: hooks[0], url: 'https://chat.example/api/hooks/w1/second' })
  },
  deleteWebhook: (id: string) => {
    calls.push(`delete:${id}`)
    hooks = hooks.filter((h) => h.id !== id)
    return Promise.resolve()
  },
  renameWebhook: (id: string, name: string) => Promise.resolve(calls.push(`rename:${id}:${name}`)),
  setWebhookAvatar: () => Promise.resolve(),
  removeWebhookAvatar: () => Promise.resolve(),
}))
vi.mock('./communityContext', () => ({
  useCommunity: () => ({
    community: { id: 'k1', name: 'Agalar' },
    channels: [
      { id: 'c1', name: 'builds', kind: 'text', category_id: null },
      { id: 'v1', name: 'Lounge', kind: 'voice', category_id: null },
      { id: 'c2', name: 'news', kind: 'text', category_id: null },
    ],
  }),
}))

describe('WebhooksSection (ADR 0123)', () => {
  beforeEach(() => {
    calls.length = 0
    hooks = []
  })

  it('creates a webhook in a text channel and shows its link once', async () => {
    render(<WebhooksSection />)
    expect(await screen.findByText('No webhooks in this channel yet.')).toBeInTheDocument()
    // Only text channels can have webhooks.
    const channel = screen.getByRole('combobox', { name: 'Channel' })
    expect(
      within(channel)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['#builds', '#news'])
    expect(screen.getByText(/not end-to-end encrypted/)).toBeInTheDocument()

    const create = screen.getByRole('button', { name: 'Create webhook' })
    expect(create).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: ' CI ' } })
    fireEvent.click(create)

    expect(await screen.findByRole('textbox', { name: 'Webhook link' })).toHaveValue(
      'https://chat.example/api/hooks/w1/first',
    )
    expect(calls).toContain('create:c1:CI')
    const list = await screen.findByRole('list', { name: 'Webhooks in builds' })
    expect(within(list).getByText('CI')).toBeInTheDocument()
    expect(within(list).getByText('No posts yet')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('')

    // Another channel: its own list, and the link is not carried over.
    fireEvent.change(channel, { target: { value: 'c2' } })
    await vi.waitFor(() => expect(calls).toContain('list:c2'))
    expect(screen.queryByRole('textbox', { name: 'Webhook link' })).toBeNull()
  })

  it('a new link is asked for first, then shown; delete asks too', async () => {
    hooks = [hook('w1', 'CI')]
    render(<WebhooksSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'New link for CI' }))
    const ask = await screen.findByRole('alertdialog', { name: /stops working at once/ })
    fireEvent.click(within(ask).getByRole('button', { name: 'Make a new link' }))
    expect(await screen.findByRole('textbox', { name: 'Webhook link' })).toHaveValue(
      'https://chat.example/api/hooks/w1/second',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete CI' }))
    const sure = await screen.findByRole('alertdialog', { name: /its posts stay/ })
    fireEvent.click(within(sure).getByRole('button', { name: 'Delete webhook' }))
    await vi.waitFor(() => expect(calls).toContain('delete:w1'))
    expect(await screen.findByText('No webhooks in this channel yet.')).toBeInTheDocument()
    // The link of a deleted webhook goes with it.
    expect(screen.queryByRole('textbox', { name: 'Webhook link' })).toBeNull()
  })

  it('renames in the row', async () => {
    hooks = [hook('w1', 'CI')]
    render(<WebhooksSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Rename CI' }))
    const field = screen.getByRole('textbox', { name: 'Rename CI' })
    fireEvent.change(field, { target: { value: 'Builds' } })
    fireEvent.submit(field)
    await vi.waitFor(() => expect(calls).toContain('rename:w1:Builds'))
  })
})

describe('a webhook post', () => {
  it('is tagged as a webhook, not end-to-end encrypted', () => {
    render(<WebhookTag />)
    expect(screen.getByText('Webhook')).toBeInTheDocument()
    expect(screen.getByText('not end-to-end encrypted')).toBeInTheDocument()
  })

  it('shows its card: the colour on the edge, the title as a link', () => {
    const { container } = render(
      <WebhookCard
        embed={{
          title: 'main #42',
          description: 'All green',
          url: 'https://ci.example/42',
          color: 0x2ea043,
        }}
      />,
    )
    const link = screen.getByRole('link', { name: 'main #42' })
    expect(link).toHaveAttribute('href', 'https://ci.example/42')
    expect(link).toHaveAttribute('rel', 'noreferrer noopener')
    opened.length = 0
    fireEvent.click(link)
    expect(opened).toEqual(['https://ci.example/42'])
    expect(screen.getByText('All green')).toBeInTheDocument()
    expect((container.firstChild as HTMLElement).style.borderLeftColor).toBe('rgb(46, 160, 67)')
  })

  it('a link that is not http(s) is shown as plain text', () => {
    render(<WebhookCard embed={{ title: 'Trap', url: 'javascript:alert(1)' }} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Trap')).toBeInTheDocument()
  })

  it('without a link the title is plain text', () => {
    render(<WebhookCard embed={{ title: 'Nightly' }} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Nightly')).toBeInTheDocument()
  })
})
