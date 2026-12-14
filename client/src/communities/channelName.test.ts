// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from '../i18n'
import { channelPlace, shownName } from './channelName'

describe('shownName (ADR 0096)', () => {
  afterEach(() => setLanguage('en'))

  it("a starting name reads in the reader's language, whoever made the community", async () => {
    expect(shownName('Metin kanalları')).toBe('Text channels')
    expect(shownName('genel')).toBe('general')
    await setLanguage('tr')
    expect(shownName('Text channels')).toBe('Metin kanalları')
    expect(shownName('Voice channels')).toBe('Ses kanalları')
    expect(shownName('General')).toBe('Genel')
    expect(channelPlace('general', 'text')).toBe('#genel')
  })

  it('a typed name stays as it was typed', async () => {
    await setLanguage('tr')
    expect(shownName('Oyun')).toBe('Oyun')
    expect(shownName('Games')).toBe('Games')
    // Case matters: "GENERAL" was typed, not given.
    expect(shownName('GENERAL')).toBe('GENERAL')
  })
})
