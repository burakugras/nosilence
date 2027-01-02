// SPDX-License-Identifier: AGPL-3.0-only
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './copyText'
import { clearToastsForTests, useToasts } from './toasts'

const said = () => renderHook(() => useToasts()).result.current.map((t) => [t.kind, t.text])
afterEach(() => clearToastsForTests())

describe('copying (ADR 0216)', () => {
  it('is true once the text is on the clipboard', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    expect(await copyText('link')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('link')
    expect(said()).toEqual([])
  })

  it('refused, or with no clipboard at all, it says so', async () => {
    const no = ['error', 'Could not copy. Select the text and copy it yourself.']
    Object.assign(navigator, { clipboard: { writeText: () => Promise.reject(new Error('no')) } })
    expect(await copyText('link')).toBe(false)
    expect(said()).toEqual([no])
    clearToastsForTests()
    Object.assign(navigator, { clipboard: undefined })
    expect(await copyText('link')).toBe(false)
    expect(said()).toEqual([no])
  })
})
