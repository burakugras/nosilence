// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SettingsModal } from './Modal'

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'voice', label: 'Voice and video' },
  { id: 'language', label: 'Language' },
]

describe('the settings sections (ADR 0103)', () => {
  it('are one Tab stop, moved through with the arrow keys; Enter opens one', () => {
    const onSection = vi.fn()
    render(
      <SettingsModal
        title="Settings"
        sections={SECTIONS}
        current="voice"
        onSection={onSection}
        onClose={() => {}}
      >
        <p>content</p>
      </SettingsModal>,
    )
    const button = (name: string) => screen.getByRole('button', { name })
    // The open section takes the focus and is the only stop.
    expect(button('Voice and video')).toHaveFocus()
    expect(button('Voice and video')).toHaveAttribute('tabindex', '0')
    expect(button('Profile')).toHaveAttribute('tabindex', '-1')
    expect(button('Language')).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(button('Voice and video'), { key: 'ArrowDown' })
    expect(button('Language')).toHaveFocus()
    fireEvent.keyDown(button('Language'), { key: 'Home' })
    expect(button('Profile')).toHaveFocus()
    fireEvent.click(button('Profile'))
    expect(onSection).toHaveBeenCalledWith('profile')
  })
})
