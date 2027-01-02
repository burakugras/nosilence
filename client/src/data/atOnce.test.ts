// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { atOnce } from './atOnce'

/** A server that answers when told to. */
function setup() {
  const asked: { value: string; yes: () => void; no: () => void }[] = []
  let shown = 'none'
  const choose = (to: string) =>
    atOnce('k', {
      from: shown,
      to,
      show: (v) => (shown = v),
      save: () =>
        new Promise<void>((yes, reject) =>
          asked.push({ value: to, yes, no: () => reject(new Error(to)) }),
        ),
    })
  return { asked, choose, shown: () => shown }
}
const settle = () => new Promise((done) => setTimeout(done))

describe('a choice shown at once (ADR 0216)', () => {
  it('shows before it is saved, and goes back when it is not', async () => {
    const { asked, choose, shown } = setup()
    const first = choose('a')
    expect(shown()).toBe('a')
    asked[0].no()
    await expect(first).rejects.toThrow('a')
    expect(shown()).toBe('none')
  })

  it('two that fail go back to what was saved, not to the first of them', async () => {
    const { asked, choose, shown } = setup()
    const both = [choose('a'), choose('b')]
    expect(shown()).toBe('b')
    asked[0].no()
    await expect(both[0]).rejects.toThrow('a')
    // The later one is still on its way.
    expect(shown()).toBe('b')
    await settle()
    asked[1].no()
    await expect(both[1]).rejects.toThrow('b')
    expect(shown()).toBe('none')
  })

  it('goes back to an earlier one that was saved', async () => {
    const { asked, choose, shown } = setup()
    const both = [choose('a'), choose('b')]
    asked[0].yes()
    await both[0]
    await settle()
    asked[1].no()
    await expect(both[1]).rejects.toThrow('b')
    expect(shown()).toBe('a')
  })

  it('sends one after the other, so the last chosen is the last saved', async () => {
    const { asked, choose, shown } = setup()
    const both = [choose('a'), choose('b')]
    await settle()
    expect(asked.map((a) => a.value)).toEqual(['a'])
    asked[0].yes()
    await settle()
    expect(asked.map((a) => a.value)).toEqual(['a', 'b'])
    asked[1].yes()
    await Promise.all(both)
    expect(shown()).toBe('b')
  })
})
