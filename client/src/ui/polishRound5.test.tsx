// SPDX-License-Identifier: AGPL-3.0-only
// What the wide polish round fixed (ADR 0157).
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { inReadersLanguage } from '../communities/channelName'
import { setLanguage } from '../i18n'
import { reminderChoices } from '../reminders/times'
import { formatDate, formatDateTime } from './dates'
import { SettingsModal } from './Modal'
import { Popover } from './Popover'

afterEach(async () => {
  await act(() => setLanguage('en'))
  vi.restoreAllMocks()
})

describe('ready times on a Sunday', () => {
  it('say Monday once, as tomorrow', () => {
    const sunday = new Date(2026, 11, 27, 16, 0)
    expect(reminderChoices(sunday).map((c) => c.key)).toEqual([
      'minutes20',
      'hour1',
      'hours3',
      'tomorrow',
    ])
    const saturday = new Date(2026, 11, 26, 16, 0)
    expect(reminderChoices(saturday).at(-1)?.key).toBe('nextWeek')
  })
})

describe('dates at the end of a sentence', () => {
  it('bring no full stop of their own', async () => {
    const day = new Date(2027, 0, 3, 9, 5)
    for (const language of ['en', 'de', 'tr', 'ru'] as const) {
      await setLanguage(language)
      expect(formatDate(day)).toMatch(/2027$/)
      expect(formatDateTime(day)).toMatch(/2027, 09:05$/)
    }
  })
})

describe('starting names', () => {
  it('follow the language each time it changes', async () => {
    const list = [{ name: 'general' }, { name: 'Board games' }]
    await setLanguage('de')
    const german = inReadersLanguage(list)
    expect(german.map((c) => c.name)).toEqual(['allgemein', 'Board games'])
    await setLanguage('tr')
    expect(inReadersLanguage(german).map((c) => c.name)).toEqual(['genel', 'Board games'])
  })
})

describe('an open popover', () => {
  it('moves with its anchor when the window changes size', () => {
    const anchor = document.createElement('button')
    let left = 700
    anchor.getBoundingClientRect = () => new DOMRect(left, 40, 30, 30)
    const { unmount } = render(
      <Popover anchor={anchor} label="Pins" onClose={() => undefined}>
        <button type="button">One</button>
      </Popover>,
    )
    const panel = screen.getByRole('dialog', { name: 'Pins' })
    expect(panel.style.left).toBe('700px')
    left = 200
    act(() => void window.dispatchEvent(new Event('resize')))
    expect(panel.style.left).toBe('200px')
    unmount()
  })
})

describe('the settings window', () => {
  it('brings the open section into sight', () => {
    const seen = vi.fn()
    const before = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    Element.prototype.scrollIntoView = function () {
      seen(this.textContent)
    }
    const sections = [
      { id: 'a', label: 'Profile' },
      { id: 'b', label: 'Account' },
    ]
    const at = (current: string) => (
      <SettingsModal
        title="Settings"
        sections={sections}
        current={current}
        onSection={() => undefined}
        onClose={() => undefined}
      >
        <h2>{current}</h2>
      </SettingsModal>
    )
    const { rerender } = render(at('a'))
    rerender(at('b'))
    expect(seen.mock.calls.flat()).toEqual(['Profile', 'Account'])
    if (before) Object.defineProperty(Element.prototype, 'scrollIntoView', before)
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })
})
