// SPDX-License-Identifier: AGPL-3.0-only
// A scrolling side list marks the edges where more continues (ADR 0088).
import { act, render } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useScrollEdges } from './scrollEdges'

function List() {
  const ref = useRef<HTMLElement>(null)
  useScrollEdges(ref)
  return <nav ref={ref} aria-label="list" />
}

const size = (el: HTMLElement, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true })
}

describe('scroll edges (ADR 0088)', () => {
  it('marks below, both, then above as the list scrolls; nothing when it all fits', () => {
    const { getByRole } = render(<List />)
    const nav = getByRole('navigation')
    expect(nav.dataset.more).toBeUndefined()
    size(nav, 600, 300)
    act(() => nav.dispatchEvent(new Event('scroll')))
    expect(nav.dataset.more).toBe('below')
    nav.scrollTop = 100
    act(() => nav.dispatchEvent(new Event('scroll')))
    expect(nav.dataset.more).toBe('above below')
    nav.scrollTop = 300
    act(() => nav.dispatchEvent(new Event('scroll')))
    expect(nav.dataset.more).toBe('above')
    size(nav, 300, 300)
    nav.scrollTop = 0
    act(() => nav.dispatchEvent(new Event('scroll')))
    expect(nav.dataset.more).toBeUndefined()
  })
})
