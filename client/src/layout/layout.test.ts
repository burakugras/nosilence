// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { initials } from '../communities/communityList'
import { setThemeChoice, setTone, TONES } from '../theme'
import {
  connectionQuality,
  getControls,
  resetControlsForTests,
  toggleDeafen,
  toggleMute,
} from '../voice/callState'

describe('theme', () => {
  it('applies the choice to <html> and keeps it on this device', () => {
    setThemeChoice('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('nosilence.theme')).toBe('light')
    setThemeChoice('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})

describe('colour', () => {
  it('applies a colour other than violet as data-tone, and violet as none (ADR 0055)', () => {
    setTone('ocean')
    expect(document.documentElement.dataset.tone).toBe('ocean')
    expect(localStorage.getItem('nosilence.tone')).toBe('ocean')
    setTone('violet')
    expect(document.documentElement.dataset.tone).toBeUndefined()
  })

  it('every colour other than violet has its dark and light tokens (ADR 0085)', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8')
    for (const tone of TONES.filter((t) => t !== 'violet')) {
      expect(css).toContain(`:root[data-tone='${tone}'] {`)
      expect(css).toContain(`:root[data-theme='light'][data-tone='${tone}'] {`)
    }
  })
})

describe('mute and deafen', () => {
  beforeEach(resetControlsForTests)

  it('deafening also mutes; undeafening brings back the earlier mute', () => {
    toggleDeafen()
    expect(getControls()).toEqual({ muted: true, deafened: true, away: false })
    toggleDeafen()
    expect(getControls()).toEqual({ muted: false, deafened: false, away: false })

    toggleMute()
    toggleDeafen()
    toggleDeafen()
    expect(getControls()).toEqual({ muted: true, deafened: false, away: false })
  })

  it('unmuting while deafened undeafens too: talking needs hearing', () => {
    toggleDeafen()
    toggleMute()
    expect(getControls()).toEqual({ muted: false, deafened: false, away: false })
  })
})

describe('small helpers', () => {
  it('connection quality from round trip and loss', () => {
    expect(connectionQuality()).toBeUndefined()
    expect(connectionQuality(40, 0.001)).toBe('good')
    expect(connectionQuality(200, 0)).toBe('fair')
    expect(connectionQuality(40, 0.05)).toBe('fair')
    expect(connectionQuality(40, 0.2)).toBe('poor')
  })

  it('two letters for the rail', () => {
    expect(initials('Oyun Gecesi')).toBe('OG')
    expect(initials('Ekip')).toBe('EK')
    expect(initials('  şehir  takımı ')).toBe('ŞT')
  })
})
