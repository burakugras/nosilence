// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest'
import { formatDate } from '../ui/dates'
import { currentLanguage, setLanguage, t } from '.'
import { deviceLanguage } from './languages'

describe('languages (ADR 0084)', () => {
  afterEach(() => setLanguage('en'))

  it("the device's first language the app speaks, else English", () => {
    expect(deviceLanguage(['tr-TR', 'en-US'])).toBe('tr')
    expect(deviceLanguage(['fr-FR', 'de-AT'])).toBe('de')
    expect(deviceLanguage(['ru'])).toBe('ru')
    // None of them: English (jsdom's own language is en-US).
    expect(deviceLanguage(['fr-FR', 'ja'])).toBe('en')
  })

  it('switching loads the words, sets <html lang>, keeps the choice, and dates follow', async () => {
    const day = new Date(2026, 11, 8, 16, 55)
    expect(formatDate(day)).toBe('8 Dec 2026')
    await setLanguage('de')
    expect(currentLanguage()).toBe('de')
    expect(document.documentElement.lang).toBe('de')
    expect(localStorage.getItem('nosilence.language')).toBe('de')
    expect(t('settings.title')).toBe('Einstellungen')
    expect(formatDate(day)).toBe('8. Dez. 2026')
    await setLanguage('ru')
    // Russian counts: one, few and many take their own forms.
    expect(t('validation.passwordMin', { count: 1 })).toBe('Используйте не менее 1 символа.')
    expect(t('validation.passwordMin', { count: 12 })).toBe('Используйте не менее 12 символов.')
  })
})
