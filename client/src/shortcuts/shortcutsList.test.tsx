// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ShortcutsList } from './ShortcutsDialog'

describe('the shortcuts list (ADR 0108)', () => {
  it('in its own dialog it scrolls, so it is a Tab stop', () => {
    render(<ShortcutsList />)
    const list = screen.getByRole('region', { name: 'Keyboard shortcuts' })
    expect(list).toHaveClass('scrolls')
    expect(list).toHaveAttribute('tabindex', '0')
  })

  it('in Settings the section scrolls: the list neither scrolls nor takes a Tab stop', () => {
    render(<ShortcutsList scrolls={false} />)
    const list = screen.getByRole('region', { name: 'Keyboard shortcuts' })
    expect(list).not.toHaveClass('scrolls')
    expect(list).not.toHaveAttribute('tabindex')
  })
})
