// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest'
import { plainText } from './format'
import { forgetNames, rememberNames, withNames } from './names'

afterEach(forgetNames)

describe('names in previews (ADR 0076)', () => {
  it('writes a known @username as the display name', () => {
    rememberNames([{ username: 'ayse_92', display_name: 'Ayşe' }])
    expect(withNames('@ayse_92 are you coming?')).toBe('@Ayşe are you coming?')
    expect(withNames('ask @AYSE_92 too')).toBe('ask @Ayşe too')
  })

  it('leaves unknown names, e-mail addresses and longer usernames alone', () => {
    rememberNames([{ username: 'cem', display_name: 'Cem' }])
    expect(withNames('@someone hi')).toBe('@someone hi')
    expect(withNames('mail cem@example.com')).toBe('mail cem@example.com')
    expect(withNames('@cem.k is not @cem')).toBe('@cem.k is not @Cem')
  })

  it('skips people without a username and keeps the newest name', () => {
    rememberNames([{ username: null, display_name: 'Nobody' }])
    rememberNames([{ username: 'cem', display_name: 'Cem' }])
    rememberNames([{ username: 'cem', display_name: 'Cem K.' }])
    expect(withNames('@cem')).toBe('@Cem K.')
  })

  it('is used by plainText, but not inside code', () => {
    rememberNames([{ username: 'ayse_92', display_name: 'Ayşe' }])
    expect(plainText('**@ayse_92** look: `@ayse_92`')).toBe('@Ayşe look: @ayse_92')
  })
})
