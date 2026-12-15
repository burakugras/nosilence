// SPDX-License-Identifier: AGPL-3.0-only
import { render, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useStreamSlot } from './screenShare'
import { StreamSlot } from './StreamSlot'

const slotNow = () => renderHook(() => useStreamSlot()).result.current

describe('where a watched screen shows (ADR 0103)', () => {
  it('under the page header; the main column only when a page has none', () => {
    const main = render(<StreamSlot fallback />)
    expect(slotNow()).toBe(main.container.firstChild)

    const page = render(
      <section>
        <header>#general</header>
        <StreamSlot />
      </section>,
    )
    // The page's, even though the main column's came first.
    expect(slotNow()).toBe(page.container.querySelector('header + .stream-slot'))

    page.unmount()
    expect(slotNow()).toBe(main.container.firstChild)
    main.unmount()
    expect(slotNow()).toBeNull()
  })
})
