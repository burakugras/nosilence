// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { latestOnly, STALE } from './latestOnly'

describe('latestOnly', () => {
  it('an older answer arriving last does not count; nor does its failure', async () => {
    const answers: ((v: string) => void)[] = []
    const fails: ((e: Error) => void)[] = []
    const load = latestOnly(
      () =>
        new Promise<string>((resolve, reject) => {
          answers.push(resolve)
          fails.push(reject)
        }),
    )
    const first = load()
    const second = load()
    const third = load()
    answers[1]('second')
    answers[0]('first')
    fails[2](new Error('offline'))
    expect(await first).toBe(STALE)
    expect(await second).toBe(STALE)
    await expect(third).rejects.toThrow('offline')
    const fourth = load()
    answers[3]('fourth')
    expect(await fourth).toBe('fourth')
  })
})
