// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { focusRegion } from '../shortcuts/regions'
import { useListKeys } from './listKeys'

function List({ rows, open }: { rows: string[]; open?: string }) {
  const ref = useRef<HTMLElement>(null)
  useListKeys(ref)
  return (
    <>
      <button type="button">Before</button>
      <nav ref={ref} aria-label="Channels" data-region="side">
        <ul>
          {rows.map((r) => (
            <li key={r} data-keys-row>
              <a href={`/${r}`} aria-current={r === open ? 'page' : undefined}>
                {r}
              </a>
              <button type="button">Bell {r}</button>
            </li>
          ))}
        </ul>
        <button type="button">Alone</button>
        <div role="dialog">
          <button type="button">In a card</button>
        </div>
      </nav>
      <button type="button">After</button>
    </>
  )
}

const link = (name: string) => screen.getByRole('link', { name })
const button = (name: string) => screen.getByRole('button', { name })
const press = (key: string, more: object = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...more })
/** What Tab reaches in the list: its controls not taken out with tabindex -1. */
const stops = () =>
  [...document.querySelectorAll<HTMLElement>('nav a, nav button')].filter(
    (el) => el.getAttribute('tabindex') !== '-1',
  )

describe('arrow keys in side lists (ADR 0090)', () => {
  it('is one stop for Tab, on the open page; a card inside keeps its own', () => {
    render(<List rows={['general', 'news', 'games']} open="news" />)
    expect(stops()).toEqual([link('news'), button('In a card')])
  })

  it('moves between rows and inside a row', () => {
    render(<List rows={['general', 'news', 'games']} />)
    link('general').focus()
    press('ArrowDown')
    expect(link('news')).toHaveFocus()
    press('ArrowRight')
    expect(button('Bell news')).toHaveFocus()
    press('ArrowRight')
    expect(link('news')).toHaveFocus()
    press('ArrowLeft')
    expect(button('Bell news')).toHaveFocus()
    // Down from the bell lands at the next row's start.
    press('ArrowDown')
    expect(link('games')).toHaveFocus()
    press('ArrowDown')
    expect(button('Alone')).toHaveFocus()
    press('ArrowDown')
    expect(button('Alone')).toHaveFocus()
    press('Home')
    expect(link('general')).toHaveFocus()
    press('End')
    expect(button('Alone')).toHaveFocus()
    press('ArrowUp')
    expect(link('games')).toHaveFocus()
    expect(stops()).toEqual([link('games'), button('In a card')])
  })

  it('makes a control the stop when it is focused another way', () => {
    render(<List rows={['general', 'news']} />)
    act(() => button('Bell news').focus())
    expect(stops()[0]).toBe(button('Bell news'))
  })

  it('finds a new stop when its row goes, and gives new rows none', async () => {
    const { rerender } = render(<List rows={['general', 'news']} />)
    act(() => link('news').focus())
    rerender(<List rows={['general', 'news', 'games']} />)
    await act(async () => {})
    expect(stops()[0]).toBe(link('news'))
    expect(link('games').tabIndex).toBe(-1)
    rerender(<List rows={['general', 'games']} />)
    await act(async () => {})
    expect(stops()[0]).toBe(link('general'))
  })

  it('lands F6 on the stop', () => {
    render(<List rows={['general', 'news']} />)
    link('general').focus()
    press('ArrowDown')
    button('Before').focus()
    focusRegion(screen.getByRole('navigation'))
    expect(link('news')).toHaveFocus()
  })

  it('leaves keys with modifiers to the app', () => {
    render(<List rows={['general', 'news']} />)
    link('general').focus()
    press('ArrowDown', { altKey: true })
    expect(link('general')).toHaveFocus()
  })
})
