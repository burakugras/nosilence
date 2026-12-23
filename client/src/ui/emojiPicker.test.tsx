// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { quickReactions, rememberReaction } from '../communities/recentReactions'
import { QUICK_REACTIONS } from '../communities/reactions'
import { EmojiPicker } from './EmojiPicker'
import { emojiRank } from './emojiList'

const picker = () => render(<EmojiPicker onPick={() => undefined} />)
const search = async (q: string) => {
  fireEvent.change(await screen.findByLabelText('Search emoji'), { target: { value: q } })
}
const results = async () => within(await screen.findByLabelText('Results')).getAllByRole('button')

describe('emoji search (ADR 0119)', () => {
  it('ranks the name itself, then names and later words starting with it', () => {
    expect(emojiRank('fire', 'fire')).toBe(0)
    expect(emojiRank('fire engine', 'fire')).toBe(1)
    expect(emojiRank('man firefighter', 'fire')).toBe(2)
    expect(emojiRank('multiplication', 'cat')).toBe(-1)
    expect(emojiRank('thumbs up', 'thumbs_up')).toBe(0)
    expect(emojiRank('flag: Turkey', 'flag tur')).toBe(1)
    expect(emojiRank('anything', '  ')).toBe(-1)
  })

  it('shows the best match first and leaves out the middle of words', async () => {
    picker()
    await search('fire')
    expect((await results())[0]).toHaveAccessibleName('fire')
    await search('cat')
    const names = (await results()).map((b) => b.getAttribute('aria-label'))
    expect(names).not.toContain('multiplication')
    expect(names).toContain('cat')
  })

  it('says nothing was found on one line, not in a grid cell', async () => {
    picker()
    await search('fire')
    await results()
    await search('zzzzqq')
    expect(screen.getByRole('status')).toHaveTextContent('No emoji found.')
    expect(screen.queryByLabelText('Results')).toBeNull()
  })

  it('names the emoji pointed at, else the first one', async () => {
    const { container } = picker()
    await search('thumbs')
    await results()
    const preview = () => container.querySelector('.emoji-preview')!
    expect(preview()).toHaveTextContent(':thumbs_up:')
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'thumbs down' }))
    expect(preview()).toHaveTextContent(':thumbs_down:')
    expect(preview()).toHaveAttribute('aria-hidden', 'true')
    // A search that takes it away leaves no name behind.
    await search('zzzzqq')
    expect(preview()).toHaveTextContent('')
  })
})

describe('recent reactions (ADR 0119)', () => {
  beforeEach(() => localStorage.removeItem('nosilence.recentReactions'))

  it('starts as the common ones', () => {
    expect(quickReactions(() => true)).toEqual(QUICK_REACTIONS)
  })

  it('puts the last added first, once, and keeps the row as long', () => {
    rememberReaction('🦄')
    rememberReaction('🔥')
    rememberReaction('🦄')
    const quick = quickReactions(() => true)
    expect(quick.slice(0, 2)).toEqual(['🦄', '🔥'])
    expect(quick.filter((e) => e === '🔥')).toHaveLength(1)
    expect(quick).toHaveLength(QUICK_REACTIONS.length)
  })

  it('leaves out what cannot be used here', () => {
    rememberReaction('c:other-community')
    expect(quickReactions((e) => !e.startsWith('c:'))).toEqual(QUICK_REACTIONS)
  })
})
