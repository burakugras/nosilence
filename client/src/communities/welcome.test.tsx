// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WelcomeDialog } from './WelcomeDialog'
import { WelcomeSetting } from './WelcomeSetting'

const calls: unknown[][] = []
const reload = vi.fn()
let rules = ['Be kind', 'No spam']
let welcome: string | null = 'Hello there\nand welcome'

vi.mock('../api/communities', () => ({
  finishOnboarding: (...args: unknown[]) => {
    calls.push(['finish', ...args])
    return Promise.resolve()
  },
  saveWelcome: (id: string, text: string, list: string[]) => {
    calls.push(['save', id, text, list])
    return Promise.resolve({
      welcome: text.trim() || null,
      rules: list.map((r) => r.trim()).filter(Boolean),
    })
  },
}))
vi.mock('./communityContext', () => ({
  useCommunity: () => ({
    community: { id: 'k1', name: 'Agalar', welcome, rules, onboarded: false },
    channels: [
      { id: 'c1', name: 'general', kind: 'text', category_id: null },
      { id: 'c2', name: 'clips', kind: 'text', category_id: null },
      { id: 'v1', name: 'Game room', kind: 'voice', category_id: null },
    ],
    reload,
  }),
}))

describe('WelcomeDialog (ADR 0125)', () => {
  beforeEach(() => {
    calls.length = 0
    reload.mockClear()
    rules = ['Be kind', 'No spam']
    welcome = 'Hello there\nand welcome'
  })

  it('shows the welcome and rules, then the channels; the unticked ones are muted', async () => {
    const onClose = vi.fn()
    render(<WelcomeDialog onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Welcome to Agalar' })).toBeInTheDocument()
    expect(screen.getByText(/Hello there/)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Be kind',
      'No spam',
    ])
    const accept = screen.getByRole('button', { name: 'I have read the rules' })
    expect(accept).toHaveFocus()
    fireEvent.click(accept)

    expect(
      screen.getByRole('heading', { name: 'What would you like to follow?' }),
    ).toBeInTheDocument()
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.every((b) => (b as HTMLInputElement).checked)).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'clips' }))
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(calls).toEqual([['finish', 'k1', ['c2']]])
    expect(reload).toHaveBeenCalled()
  })

  it('without rules it says Continue, not that the rules were read', () => {
    rules = []
    render(<WelcomeDialog onClose={() => {}} />)
    expect(screen.queryByText('Rules')).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
  })
})

describe('WelcomeSetting (ADR 0125)', () => {
  beforeEach(() => {
    calls.length = 0
  })

  it('edits the welcome and the rules; a new rule row, a removed one, saved', async () => {
    render(<WelcomeSetting id="k1" welcome="Hi" rules={['Be kind']} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Welcome text' }), {
      target: { value: 'Hello' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add a rule' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Rule 2' }), {
      target: { value: 'No spam' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add a rule' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove rule 1' }))
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('No spam')

    fireEvent.click(screen.getByRole('button', { name: 'Save welcome screen' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(calls).toEqual([['save', 'k1', 'Hello', ['No spam', '']]])
    // The blank row was left out; one row stays.
    expect(screen.getAllByRole('textbox', { name: /^Rule/ })).toHaveLength(1)
  })
})
