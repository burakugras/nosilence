// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PendingFiles } from './PendingFiles'

describe('files waiting in the composer (ADR 0104)', () => {
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  afterEach(() => {
    URL.createObjectURL = original.create
    URL.revokeObjectURL = original.revoke
  })

  it('a picture shows small, another file its icon; the size has its own place', () => {
    const made: string[] = []
    const revoked: string[] = []
    URL.createObjectURL = (f: Blob) => (made.push((f as File).name), `blob:${(f as File).name}`)
    URL.revokeObjectURL = (u: string) => void revoked.push(u)
    const onRemove = vi.fn()
    const photo = new File([new Uint8Array(2048)], 'map.png', { type: 'image/png' })
    const notes = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    const { unmount } = render(
      <PendingFiles files={[photo, notes]} disabled={false} onRemove={onRemove} />,
    )
    const [first, second] = within(
      screen.getByRole('list', { name: 'Files to send' }),
    ).getAllByRole('listitem')
    expect(first.querySelector('img.pending-thumb')).toHaveAttribute('src', 'blob:map.png')
    expect(second.querySelector('img')).toBeNull()
    expect(first.querySelector('.size')).toHaveTextContent('2 KB')
    expect(made).toEqual(['map.png'])

    fireEvent.click(within(second).getByRole('button', { name: 'Remove notes.txt' }))
    expect(onRemove).toHaveBeenCalledWith(1)

    // The picture's address is let go with it.
    unmount()
    expect(revoked).toEqual(['blob:map.png'])
  })
})
