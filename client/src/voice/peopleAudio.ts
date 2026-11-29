// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How loud each person sounds to this user, and whom they muted for
 * themselves (ADR 0024). Kept on this device, per person; nobody else is told.
 */
import { useSyncExternalStore } from 'react'

export type PersonAudio = {
  /** 0 to 2 (0 % to 200 %). */
  volume: number
  /** Muted for this user only. */
  muted: boolean
}

export const MAX_VOLUME = 2
export const DEFAULT_AUDIO: PersonAudio = { volume: 1, muted: false }

const STORAGE_KEY = 'nosilence.person-audio'

type People = Readonly<Record<string, PersonAudio>>

function valid(value: unknown): PersonAudio | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { volume, muted } = value as Partial<PersonAudio>
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return undefined
  return { volume: clamp(volume), muted: muted === true }
}

const clamp = (volume: number) => Math.min(MAX_VOLUME, Math.max(0, volume))

function read(): People {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>
    const people: Record<string, PersonAudio> = {}
    for (const [id, value] of Object.entries(raw ?? {})) {
      const audio = valid(value)
      if (audio) people[id] = audio
    }
    return people
  } catch {
    return {}
  }
}

let people: People | undefined
const listeners = new Set<() => void>()

const snapshot = () => (people ??= read())

/** Changes one person's volume or mute; back at the defaults they are forgotten. */
export function setPersonAudio(id: string, change: Partial<PersonAudio>) {
  const next = { ...DEFAULT_AUDIO, ...snapshot()[id], ...change }
  next.volume = clamp(next.volume)
  const all: Record<string, PersonAudio> = { ...snapshot() }
  if (next.volume === DEFAULT_AUDIO.volume && !next.muted) delete all[id]
  else all[id] = next
  people = all
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Private windows may refuse storage; the change still applies until reload.
  }
  listeners.forEach((l) => l())
}

export const personAudio = (id: string): PersonAudio => snapshot()[id] ?? DEFAULT_AUDIO

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Everyone with a changed volume or muted, re-rendering on changes. */
export const usePeopleAudio = (): People => useSyncExternalStore(subscribe, snapshot)

/** Tests only: forget the cached values. */
export function resetPeopleAudioForTests() {
  people = undefined
}
