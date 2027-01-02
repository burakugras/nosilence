// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emitUserEventForTests } from '../gateway/userLive'
import { OwnershipOffers } from './OwnershipOffers'

const offered = [{ id: 'o1', community: { id: 'c1', name: 'Raiders' } }]
const api = vi.hoisted(() => ({ listOffers: vi.fn() }))
vi.mock('../api/communities', () => api)
beforeEach(() => void api.listOffers.mockResolvedValue(offered))

describe('ownership offers on Home', () => {
  it('names the community as a link to it', async () => {
    render(<OwnershipOffers />)
    const link = await screen.findByRole('link', { name: 'Raiders' })
    expect(link).toHaveAttribute('href', '/c/c1')
    expect(screen.getByRole('status')).toHaveTextContent(
      'You are offered ownership of Raiders. Open it to answer.',
    )
  })

  it('one withdrawn goes from an open Home, and stays while nothing is heard (ADR 0215)', async () => {
    render(<OwnershipOffers />)
    await screen.findByRole('link', { name: 'Raiders' })
    api.listOffers.mockRejectedValueOnce(new Error('offline'))
    await act(async () => emitUserEventForTests('offers_changed', {}))
    expect(screen.getByRole('link', { name: 'Raiders' })).toBeInTheDocument()
    api.listOffers.mockResolvedValueOnce([])
    await act(async () => emitUserEventForTests('offers_changed', {}))
    expect(screen.queryByRole('link', { name: 'Raiders' })).toBeNull()
  })
})
