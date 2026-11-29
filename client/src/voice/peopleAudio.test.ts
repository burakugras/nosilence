// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest'
import { personAudio, resetPeopleAudioForTests, setPersonAudio } from './peopleAudio'

describe('per-person audio (ADR 0024)', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPeopleAudioForTests()
  })

  it('is 100 % and not muted until changed', () => {
    expect(personAudio('a')).toEqual({ volume: 1, muted: false })
  })

  it('keeps each person’s volume and mute on this device, between 0 and 200 %', () => {
    setPersonAudio('a', { volume: 1.5 })
    setPersonAudio('b', { muted: true })
    setPersonAudio('c', { volume: 7 })
    resetPeopleAudioForTests()
    expect(personAudio('a')).toEqual({ volume: 1.5, muted: false })
    expect(personAudio('b')).toEqual({ volume: 1, muted: true })
    expect(personAudio('c').volume).toBe(2)
  })

  it('forgets someone back at the defaults', () => {
    setPersonAudio('a', { volume: 0.5 })
    setPersonAudio('a', { volume: 1 })
    expect(JSON.parse(localStorage.getItem('nosilence.person-audio')!)).toEqual({})
  })

  it('ignores broken stored values', () => {
    localStorage.setItem('nosilence.person-audio', '{"a":{"volume":"loud"},"b":{"volume":0.2}}')
    expect(personAudio('a')).toEqual({ volume: 1, muted: false })
    expect(personAudio('b')).toEqual({ volume: 0.2, muted: false })
  })
})
