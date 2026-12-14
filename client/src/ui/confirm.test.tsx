// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { confirmAction } from './confirm'

describe('confirmAction (ADR 0097)', () => {
  it('asks in the app: the action says yes, Escape and a click outside say no', async () => {
    let answer: Promise<boolean> | undefined
    act(() => {
      answer = confirmAction('Delete this message?', 'Delete')
    })
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this message?' })
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toHaveClass('danger')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await expect(answer).resolves.toBe(true)
    expect(screen.queryByRole('alertdialog')).toBeNull()

    act(() => {
      answer = confirmAction('Leave this group?', 'Leave group')
    })
    fireEvent.keyDown(document, { key: 'Escape' })
    await expect(answer).resolves.toBe(false)

    act(() => {
      answer = confirmAction('Unban Cem?', 'Unban', { danger: false })
    })
    expect(screen.getByRole('button', { name: 'Unban' })).not.toHaveClass('danger')
    fireEvent.mouseDown(document.querySelector('.modal-backdrop')!)
    await expect(answer).resolves.toBe(false)
  })

  it('a second question answers the first with no', async () => {
    let first: Promise<boolean> | undefined
    act(() => {
      first = confirmAction('Delete A?', 'Delete')
      void confirmAction('Delete B?', 'Delete')
    })
    await expect(first).resolves.toBe(false)
    expect(screen.getByRole('alertdialog', { name: 'Delete B?' })).toBeInTheDocument()
  })
})
