// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OwnershipOffers } from './OwnershipOffers'

vi.mock('../api/communities', () => ({
  listOffers: () => Promise.resolve([{ id: 'o1', community: { id: 'c1', name: 'Raiders' } }]),
}))

describe('ownership offers on Home', () => {
  it('names the community as a link to it', async () => {
    render(<OwnershipOffers />)
    const link = await screen.findByRole('link', { name: 'Raiders' })
    expect(link).toHaveAttribute('href', '/c/c1')
    expect(screen.getByRole('status')).toHaveTextContent(
      'You are offered ownership of Raiders. Open it to answer.',
    )
  })
})
