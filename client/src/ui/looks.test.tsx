// SPDX-License-Identifier: AGPL-3.0-only
import { act, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FigureArt } from './Avatar'
import { FIGURE_COLOURS, figureFor, PATTERNS } from './colors'
import { looksIn, rememberLooks } from './looks'

describe('a chosen pattern and colour (ADR 0160)', () => {
  it('replaces the ones the id gives; unknown names do not', () => {
    const own = figureFor('u1', null)
    const chosen = figureFor('u1', 'ring.mint')
    expect(chosen).toMatchObject({ pattern: 'ring', colour: 'mint', bg: '#bdebe3', turn: own.turn })
    expect(figureFor('u1', 'star.red')).toEqual(own)
    for (const pattern of PATTERNS)
      for (const colour of FIGURE_COLOURS) {
        const f = figureFor('u1', `${pattern}.${colour}`)
        expect(f.accent).not.toBe(f.fg)
      }
  })

  it('is found beside people anywhere in an answer', () => {
    const answer = {
      members: [{ user_id: 'u1', id: 'membership', look: 'ring.mint' }],
      messages: [
        { id: 'm1', author: { id: 'u2', look: null } },
        { id: 'm2', author: null },
      ],
      community: { id: 'c1', color: 'mint' },
    }
    expect(looksIn(answer)).toEqual([
      { id: 'u1', look: 'ring.mint' },
      { id: 'u2', look: null },
    ])
  })

  it('shows at once where the person is on screen, and goes when taken back', () => {
    const { container } = render(<FigureArt id="u1" />)
    const before = container.innerHTML
    const other = figureFor('u1', null).pattern === 'ring' ? 'moon.rose' : 'ring.rose'
    act(() => rememberLooks([{ id: 'u1', look: other }]))
    expect(container.innerHTML).not.toBe(before)
    // An answer that does not say leaves it.
    act(() => rememberLooks([{ id: 'u1' }]))
    expect(container.innerHTML).not.toBe(before)
    act(() => rememberLooks([{ id: 'u1', look: null }]))
    expect(container.innerHTML).toBe(before)
  })
})
