// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { regions, skipToContent, stepRegion } from './regions'

// jsdom lays nothing out: every element counts as shown unless marked hidden.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    const list = this.closest('[data-hidden]') ? [] : [new DOMRect(0, 0, 10, 10)]
    return Object.assign(list, { item: (i: number) => list[i] ?? null }) as unknown as DOMRectList
  })
  document.body.innerHTML = `
    <nav data-region="communities"><a href="/">Home</a><a href="/c/1" aria-current="page">One</a></nav>
    <nav data-region="side"><a href="/c/1/a">a</a></nav>
    <main id="main" data-region="main">
      <ol data-region="messages">
        <li data-message-id="m1" tabindex="-1">first</li>
        <li data-message-id="m2" tabindex="0">second</li>
      </ol>
      <textarea data-region="composer"></textarea>
    </main>
    <aside data-region="members" data-hidden><button>someone</button></aside>
    <div aria-modal="true"><div data-region="inside"><button>x</button></div></div>`
})

afterEach(() => vi.restoreAllMocks())

const focused = () => document.activeElement as HTMLElement

describe('the areas F6 steps through (ADR 0086)', () => {
  it('are the innermost ones, shown and outside open windows', () => {
    expect(regions().map((r) => r.dataset.region)).toEqual([
      'communities',
      'side',
      'messages',
      'composer',
    ])
  })

  it('F6 goes round them, landing on the page or message in use', () => {
    stepRegion(1)
    expect(focused()).toHaveTextContent('One')
    stepRegion(1)
    expect(focused()).toHaveTextContent('a')
    stepRegion(1)
    expect(focused().dataset.messageId).toBe('m2')
    stepRegion(1)
    expect(focused().tagName).toBe('TEXTAREA')
    stepRegion(1)
    expect(focused()).toHaveTextContent('One')
    stepRegion(-1)
    expect(focused().tagName).toBe('TEXTAREA')
  })

  it('a main column with no areas inside is one itself', () => {
    document.querySelector('ol')?.remove()
    document.querySelector('textarea')?.remove()
    expect(regions().map((r) => r.dataset.region)).toEqual(['communities', 'side', 'main'])
    stepRegion(-1)
    expect(focused().id).toBe('main')
  })

  it('"Skip to content" goes to the first area in the main column', () => {
    skipToContent(document.getElementById('main'))
    expect(focused().dataset.messageId).toBe('m2')
  })
})
