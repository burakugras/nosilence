// SPDX-License-Identifier: AGPL-3.0-only
import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LinkCard } from './LinkCard'
import type { LinkPreview } from './preview'

let opened: (src: string) => void
let failed: (e: Error) => void
vi.mock('../attachments/files', () => ({
  open: () =>
    new Promise<string>((resolve, reject) => {
      opened = resolve
      failed = reject
    }),
}))

const link = {
  url: 'https://games.example/catan',
  title: 'Catan',
  image: { url: '/api/attachments/1' },
} as unknown as LinkPreview

describe('LinkCard', () => {
  it("keeps the picture's place while it opens (ADR 0156)", async () => {
    const { container } = render(<LinkCard link={link} />)
    expect(container.querySelector('span.link-card-picture')).not.toBeNull()
    await act(async () => opened('blob:picture'))
    expect(container.querySelectorAll('.link-card-picture')).toHaveLength(1)
    expect(container.querySelector('img.link-card-picture')).toHaveAttribute('src', 'blob:picture')
  })

  it('gives the place up when the picture does not open, and has none without a picture', async () => {
    const { container, rerender } = render(<LinkCard link={link} />)
    await act(async () => failed(new Error('gone')))
    expect(container.querySelector('.link-card-picture')).toBeNull()
    rerender(<LinkCard link={{ ...link, image: undefined }} />)
    expect(container.querySelector('.link-card-picture')).toBeNull()
  })
})
