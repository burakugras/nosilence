// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURES, findFeatures, mayOpen } from './features'
import { HelpDialog } from './HelpDialog'
import { setHelpOpen } from './helpStore'

const settings = vi.hoisted(() => ({ user: vi.fn(), community: vi.fn() }))
vi.mock('../settings/settingsDialog', () => ({
  openUserSettings: settings.user,
  openCommunitySettings: settings.community,
}))

// jsdom does not scroll.
Element.prototype.scrollIntoView = () => {}

afterEach(() => {
  act(() => setHelpOpen(false))
  settings.user.mockClear()
})

describe('finding a feature (ADR 0137)', () => {
  it('every word must be found; titles holding one come first', () => {
    expect(findFeatures('')).toHaveLength(FEATURES.length)
    expect(findFeatures('camera')[0].id).toBe('voiceSettings')
    expect(findFeatures('draw together').map((f) => f.id)).toEqual(['whiteboard'])
    expect(findFeatures('Whiteboard')[0].id).toBe('whiteboard')
    expect(findFeatures('nothing like this')).toEqual([])
  })

  it('every feature has its words in every language', async () => {
    const { default: tr } = await import('../i18n/locales/tr/help')
    const { default: en } = await import('../i18n/locales/en/help')
    for (const f of FEATURES) {
      const id = f.id as keyof typeof en.features
      expect(en.features[id]?.title, f.id).toBeTruthy()
      expect(tr.features[id]?.text, f.id).toBeTruthy()
    }
  })

  it('a community setting opens only for its owner (or its moderators)', () => {
    const stats = FEATURES.find((f) => f.id === 'statistics')!.action
    const automod = FEATURES.find((f) => f.id === 'autoModeration')!.action
    expect(mayOpen(stats, 'owner')).toBe(true)
    expect(mayOpen(stats, 'moderator')).toBe(false)
    expect(mayOpen(automod, 'moderator')).toBe(true)
    expect(mayOpen(automod, 'member')).toBe(false)
    expect(mayOpen(automod, undefined)).toBe(false)
    expect(mayOpen({ kind: 'user', section: 'voice' }, undefined)).toBe(true)
  })
})

describe('the help', () => {
  it('opens with the box focused: arrows and Enter work at once', () => {
    render(<HelpDialog />)
    act(() => setHelpOpen(true))
    const box = screen.getByRole('combobox', { name: 'Look for a feature' })
    expect(document.activeElement).toBe(box)

    fireEvent.change(box, { target: { value: 'theme' } })
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(settings.user).toHaveBeenCalledWith('appearance')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('without a word, in groups; a feature with no place to open says how', () => {
    render(<HelpDialog />)
    act(() => setHelpOpen(true))
    expect(screen.getByRole('group', { name: 'Voice and calls' })).toBeInTheDocument()
    const box = screen.getByRole('combobox', { name: 'Look for a feature' })
    fireEvent.change(box, { target: { value: 'whiteboard' } })
    const row = screen.getByRole('option', { name: /Whiteboard/ })
    expect(row).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
