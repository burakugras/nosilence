// SPDX-License-Identifier: AGPL-3.0-only
import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetAvatarsForTests } from './avatars'
import { CommunityMark } from './CommunityMark'

const asked: string[] = []
let answer: Blob | undefined

vi.mock('../api/http', async (original) => ({
  ...(await original<typeof import('../api/http')>()),
  fetchBlob: (path: string) => {
    asked.push(path)
    return Promise.resolve(answer)
  },
}))

describe('CommunityMark', () => {
  beforeEach(() => {
    asked.length = 0
    answer = new Blob(['x'], { type: 'image/webp' })
    URL.createObjectURL = () => 'blob:picture'
    URL.revokeObjectURL = () => {}
  })
  afterEach(resetAvatarsForTests)

  it('shows four shapes without a picture, and asks for none', () => {
    const { container } = render(<CommunityMark id="c1" color="mint" picture={null} />)
    expect(container.querySelectorAll('.q')).toHaveLength(4)
    expect(asked).toEqual([])
  })

  it('shows the picture of its version (ADR 0159)', async () => {
    const { container } = render(<CommunityMark id="c1" picture={7} size="large" />)
    await waitFor(() =>
      expect(container.querySelector('img')).toHaveAttribute('src', 'blob:picture'),
    )
    expect(asked).toEqual(['/api/communities/c1/picture?v=7'])
    expect(container.querySelector('.community-mark.picture.large')).toBeInTheDocument()
  })

  it('keeps the shapes when the picture does not load', async () => {
    answer = undefined
    const { container } = render(<CommunityMark id="c1" picture={8} />)
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(container.querySelectorAll('.q')).toHaveLength(4)
  })

  it('shows the picture an invite brings, without asking', () => {
    const { container } = render(<CommunityMark id="c1" image="UklGRg==" />)
    expect(container.querySelector('img')).toHaveAttribute('src', 'data:image/webp;base64,UklGRg==')
    expect(asked).toEqual([])
  })
})
