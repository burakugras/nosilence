// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cameFrom, navigate } from '../router'
import { goUp, lastCommunity, listFor, rememberCommunity, viewOf } from './phoneView'

const here = () => window.location.pathname + window.location.search

describe('a phone’s views', () => {
  beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
  })

  it('knows its views and nothing else', () => {
    expect(viewOf(new URLSearchParams('view=list'))).toBe('list')
    expect(viewOf(new URLSearchParams('view=you'))).toBe('you')
    expect(viewOf(new URLSearchParams('view=other'))).toBeUndefined()
    expect(viewOf(new URLSearchParams(''))).toBeUndefined()
  })

  it('finds the list a page belongs to', () => {
    expect(listFor('/c/one/two')).toBe('/c/one?view=list')
    expect(listFor('/c/one')).toBe('/c/one?view=list')
    expect(listFor('/messages/x')).toBe('/?view=list')
    expect(listFor('/friends')).toBe('/?view=list')
  })

  it('goes back the way it came, or to the list in the page’s place', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    navigate('/c/one?view=list')
    navigate('/c/one/two')
    expect(cameFrom()).toBe('/c/one?view=list')
    goUp('/c/one/two')
    expect(back).toHaveBeenCalledOnce()

    // From a notification: the list was never open.
    navigate('/messages/x')
    const pages = window.history.length
    goUp('/messages/x')
    expect(back).toHaveBeenCalledOnce()
    expect(here()).toBe('/?view=list')
    expect(window.history.length).toBe(pages)
    back.mockRestore()
  })

  it('opens the last community visited, if it is still there', () => {
    expect(lastCommunity([])).toBeUndefined()
    expect(lastCommunity(['a', 'b'])).toBe('a')
    rememberCommunity('b')
    expect(lastCommunity(['a', 'b'])).toBe('b')
    expect(lastCommunity(['a'])).toBe('a')
  })
})
