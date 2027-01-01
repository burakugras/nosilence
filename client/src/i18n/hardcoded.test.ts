// SPDX-License-Identifier: AGPL-3.0-only
// Words for people come from the word files (ADR 0084). A scan for the forms
// that slipped through before (ADR 0089): an English singular and plural
// picked in code, and English words written into a template string.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = (readdirSync('src', { recursive: true }) as string[])
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.|[\\/]locales[\\/]/.test(f))
  .map((f) => [f, readFileSync(join('src', f), 'utf8')] as const)

describe('no English left in code (ADR 0089)', () => {
  it('no singular and plural picked in code', () => {
    const found = files.flatMap(([f, text]) =>
      [...text.matchAll(/=== 1 \? '[a-z]+' : '[a-z]+'/g)].map((m) => `${f}: ${m[0]}`),
    )
    expect(found).toEqual([])
  })

  it('no plural made by adding an s (ADR 0211)', () => {
    const found = files.flatMap(([f, text]) =>
      [...text.matchAll(/\$\{[^}]+\} \$\{[^}]+\}s\b/g)].map((m) => `${f}: ${m[0]}`),
    )
    expect(found).toEqual([])
  })

  it('no English words after a value in a template string', () => {
    const words = '(interested|members?|votes?|messages?|people|unread|more|ago)'
    const pattern = new RegExp(`\\$\\{[^}]+\\} ${words}\\b`, 'g')
    const found = files.flatMap(([f, text]) =>
      [...text.matchAll(pattern)].map((m) => `${f}: ${m[0]}`),
    )
    expect(found).toEqual([])
  })
})
