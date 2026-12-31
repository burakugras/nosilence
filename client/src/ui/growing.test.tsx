// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STEP, useGrowing } from './growing'

function People({ count }: { count: number }) {
  const { drawn, end } = useGrowing(count)
  return (
    <>
      <ul>{Array.from({ length: count }, (_, i) => <li key={i}>{i}</li>).slice(0, drawn)}</ul>
      {end}
    </>
  )
}

describe('long lists, a part at a time (ADR 0201)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const rows = () => screen.getAllByRole('listitem').length

  it('more rows come as the end nears, until all are there', () => {
    let near: (() => void) | undefined
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
          near = () => seen([{ isIntersecting: true }])
        }
        observe() {}
        disconnect() {
          near = undefined
        }
      },
    )
    render(<People count={STEP * 2 + 5} />)
    expect(rows()).toBe(STEP)
    act(() => near!())
    expect(rows()).toBe(STEP * 2)
    act(() => near!())
    expect(rows()).toBe(STEP * 2 + 5)
    expect(near).toBeUndefined()
  })

  it('all at once where the browser cannot watch', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    render(<People count={STEP * 3} />)
    expect(rows()).toBe(STEP * 3)
  })
})
