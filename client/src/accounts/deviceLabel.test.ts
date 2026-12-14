// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from '../i18n'
import { deviceLabel } from './deviceLabel'

describe('device names in the user language (ADR 0091)', () => {
  afterEach(async () => {
    await setLanguage('en')
  })

  it('keeps English as the server wrote it', () => {
    expect(deviceLabel('Chrome on Windows')).toBe('Chrome on Windows')
    expect(deviceLabel('Nosilence app on Windows')).toBe('Nosilence app on Windows')
    expect(deviceLabel('Firefox')).toBe('Firefox')
    expect(deviceLabel(null)).toBeNull()
  })

  it('says it in the chosen language', async () => {
    await setLanguage('ru')
    expect(deviceLabel('Chrome on Windows')).toBe('Chrome на Windows')
    await setLanguage('tr')
    expect(deviceLabel('Nosilence app on macOS')).toBe('macOS üzerinde Nosilence uygulaması')
    await setLanguage('de')
    expect(deviceLabel('Nosilence app')).toBe('Nosilence-App')
  })
})
