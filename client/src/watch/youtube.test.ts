// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  attachWatch,
  getWatch,
  receiveWatch,
  resetWatchForTests,
  setSourceTitle,
  startWatch,
} from './watchTogether'
import { allowYouTube, embedUrl, parseYouTube, youTubeAllowed } from './youtube'

describe('YouTube links (ADR 0128)', () => {
  it('finds the video in the usual links', () => {
    const id = 'dQw4w9WgXcQ'
    for (const link of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?v=${id}&list=PL1`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://music.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
      `  https://youtu.be/${id}  `,
    ])
      expect(parseYouTube(link), link).toEqual({ id, start: 0 })
  })

  it('reads the start time', () => {
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=90')?.start).toBe(90)
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=1m30s')?.start).toBe(90)
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s')?.start).toBe(3723)
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=soon')?.start).toBe(0)
  })

  it('refuses what is not a YouTube video', () => {
    for (const link of [
      'dQw4w9WgXcQ',
      'https://vimeo.com/123',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/channel/UC123',
      'javascript:alert(1)',
    ])
      expect(parseYouTube(link), link).toBeUndefined()
  })

  it('gives the host controls and a viewer none', () => {
    expect(embedUrl('dQw4w9WgXcQ', true)).toMatch(
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?.*controls=1/,
    )
    expect(embedUrl('dQw4w9WgXcQ', false)).toContain('controls=0')
    expect(embedUrl('dQw4w9WgXcQ', false)).toContain('enablejsapi=1')
  })

  it('remembers "do not ask again" on the device', () => {
    localStorage.clear()
    expect(youTubeAllowed()).toBe(false)
    allowYouTube()
    expect(youTubeAllowed()).toBe(true)
    localStorage.clear()
  })
})

describe('a YouTube session', () => {
  let sent: { session?: { source: unknown } }[]
  beforeEach(() => {
    sent = []
    attachWatch({
      selfId: 'me',
      selfName: () => 'Me',
      send: async (d) => {
        sent.push(JSON.parse(new TextDecoder().decode(d)))
      },
    })
  })
  afterEach(() => resetWatchForTests())

  it('starts at the link time and tells everyone the title once known', () => {
    startWatch({ kind: 'youtube', id: 'dQw4w9WgXcQ' }, '', false, 42)
    expect(getWatch().session).toMatchObject({ position: 42, source: { kind: 'youtube' } })
    setSourceTitle('A song')
    expect(sent.at(-1)?.session?.source).toEqual({
      kind: 'youtube',
      id: 'dQw4w9WgXcQ',
      title: 'A song',
    })
  })

  it('takes only well-formed video ids from others', () => {
    const session = (id: string) => ({
      id: 's',
      host: 'bob',
      hostName: 'Bob',
      source: { kind: 'youtube', id },
      playing: true,
      position: 0,
      startedAt: 1,
    })
    const send = (s: unknown) =>
      receiveWatch(
        new TextEncoder().encode(JSON.stringify({ v: 1, t: 'session', session: s })),
        'bob',
      )
    send(session('../../evil'))
    expect(getWatch().session).toBeNull()
    send(session('dQw4w9WgXcQ'))
    expect(getWatch().session?.source).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ' })
  })
})

describe('asking before YouTube', () => {
  it('can be turned back on in Privacy', async () => {
    const { setYouTubeAllowed } = await import('./youtube')
    setYouTubeAllowed(true)
    expect(youTubeAllowed()).toBe(true)
    setYouTubeAllowed(false)
    expect(youTubeAllowed()).toBe(false)
  })
})
