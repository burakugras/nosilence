// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import { fold, match } from './match'
import { buildPlaces, rankPlaces } from './places'

describe('match', () => {
  it('ignores case and Turkish letters', () => {
    expect(fold('İstanbul Şükrü ığdır')).toBe('istanbul sukru igdir')
    expect(match('sukru', 'Şükrü')?.hits).toEqual([0, 1, 2, 3, 4])
    expect(match('HAFTA', 'Hafta sonu ekibi')).not.toBeNull()
  })

  it('finds letters in order, not only side by side', () => {
    expect(match('gnrl', 'general')?.hits).toEqual([0, 2, 4, 6])
    expect(match('hse', 'Hafta sonu ekibi')?.hits).toEqual([0, 6, 11])
    expect(match('lrg', 'general')).toBeNull()
  })

  it('puts a name that starts with the words first', () => {
    const start = match('gen', 'general')!.score
    const word = match('gen', 'off general')!.score
    const inside = match('gen', 'oxygen')!.score
    const scattered = match('gen', 'game night')!.score
    expect(start).toBeGreaterThan(word)
    expect(word).toBeGreaterThan(inside)
    expect(inside).toBeGreaterThan(scattered)
  })

  it('counts an emoji as one character for highlighting', () => {
    expect(match('chat', '🎮 chat')?.hits).toEqual([2, 3, 4, 5])
  })
})

const me = 'u-me'
const ali = { id: 'u-ali', display_name: 'Ali', username: 'ali' }
const zeynep = { id: 'u-zey', display_name: 'Zeynep', username: 'zeynep' }
const direct: ConversationSummary = {
  id: 'd1',
  kind: 'direct',
  name: null,
  owner_id: null,
  members: [{ id: me, display_name: 'Me', username: 'me' }, ali],
  last_message_at: null,
  unread: 2,
}
const all = buildPlaces(
  {
    communities: [{ id: 'c1', name: 'Oyun gecesi' }],
    channels: [
      { id: 'ch1', name: 'general', kind: 'text', community_id: 'c1', unread: 3, mentions: 0 },
      { id: 'ch2', name: 'Lobby', kind: 'voice', community_id: 'c1', unread: 0, mentions: 0 },
      { id: 'ch3', name: 'gaming', kind: 'text', community_id: 'c1', unread: 1, mentions: 1 },
    ],
  },
  [direct],
  [ali, zeynep],
  me,
)

describe('places', () => {
  it('has communities, channels, conversations and friends without one', () => {
    expect(all.map((p) => [p.kind, p.name, p.key])).toEqual([
      ['community', 'Oyun gecesi', '/c/c1'],
      ['text', 'general', '/c/c1/ch1'],
      ['voice', 'Lobby', '/c/c1/ch2'],
      ['text', 'gaming', '/c/c1/ch3'],
      ['direct', 'Ali', '/messages/d1'],
      ['friend', 'Zeynep', 'friend:u-zey'],
    ])
    expect(all[0]).toMatchObject({ unread: 4, mentions: 1 })
    expect(all[1].detail).toBe('Oyun gecesi')
  })

  it('with nothing typed: unread places, mentions first, then recent ones', () => {
    const rows = rankPlaces(all, '', ['/c/c1/ch2', '/c/c1/ch1', '/gone'])
    expect(rows.map((p) => p.key)).toEqual([
      '/messages/d1', // two direct messages count as two mentions
      '/c/c1/ch3', // one mention
      '/c/c1/ch1',
      '/c/c1/ch2', // recent
    ])
  })

  it('# keeps channels, @ keeps people', () => {
    expect(rankPlaces(all, '#g', []).map((p) => p.name)).toEqual(['gaming', 'general'])
    expect(rankPlaces(all, '@', []).map((p) => p.name)).toEqual(['Ali'])
    expect(rankPlaces(all, '@zey', []).map((p) => p.name)).toEqual(['Zeynep'])
  })

  it('a recent place wins over an equal match', () => {
    expect(
      rankPlaces(all, 'g', [])
        .map((p) => p.name)
        .slice(0, 2),
    ).toEqual(['gaming', 'general'])
    expect(rankPlaces(all, 'g', ['/c/c1/ch1'])[0].name).toBe('general')
  })

  it('the community open now comes first among equal names (ADR 0094)', () => {
    const two = buildPlaces(
      {
        communities: [
          { id: 'c1', name: 'Oyun gecesi', color: 'sun' },
          { id: 'c2', name: 'Kitap kulübü' },
        ],
        channels: [
          { id: 'a', name: 'general', kind: 'text', community_id: 'c1', unread: 0, mentions: 0 },
          { id: 'b', name: 'general', kind: 'text', community_id: 'c2', unread: 0, mentions: 0 },
        ],
      },
      [],
      [],
      me,
    )
    expect(two[2]).toMatchObject({ detail: 'Oyun gecesi', color: 'sun' })
    const first = (here?: string) => rankPlaces(two, 'general', [], 20, here)[0].detail
    expect(first('c2')).toBe('Kitap kulübü')
    expect(first('c1')).toBe('Oyun gecesi')
  })
})
