// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import en from './locales/en'
import de from './locales/de'
import ru from './locales/ru'
import tr from './locales/tr'

/** Every string under its dotted key. */
function flat(words: object, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(words)) {
    const path = prefix + key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flat(value as object, `${path}.`)) out.set(k, v)
  }
  return out
}

const PLURAL = /_(zero|one|two|few|many|other)$/
const placeholders = (s: string) =>
  [...s.matchAll(/\{\{(\w+)\}\}|<(\w+)>/g)].map((m) => m[1] ?? `<${m[2]}>`).sort()

describe('the four languages (ADR 0084)', () => {
  const source = flat(en)
  for (const [name, words] of Object.entries({ de, tr, ru })) {
    const other = flat(words)
    it(`${name}: every English key, no stray ones, the same placeholders`, () => {
      for (const key of source.keys()) expect(other.has(key), `${name} misses ${key}`).toBe(true)
      for (const [key, value] of other) {
        const base = key.replace(PLURAL, '')
        expect(source.has(base), `${name} has a stray ${key}`).toBe(true)
        expect(placeholders(value), `${name} ${key}`).toEqual(placeholders(source.get(base)!))
        expect(value.trim(), `${name} ${key} is empty`).not.toBe('')
      }
    })
  }
})
