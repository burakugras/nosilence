// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const root = document.documentElement
let seen: EventTarget & { height: number; scale: number }

beforeEach(async () => {
  vi.resetModules()
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined }))
  vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(699)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  seen = Object.assign(new EventTarget(), { height: 699, scale: 1 })
  const { keepAboveKeyboard } = await import('./phone')
  keepAboveKeyboard(seen as unknown as VisualViewport)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const shown = (height: number, scale = 1) => {
  Object.assign(seen, { height, scale })
  seen.dispatchEvent(new Event('resize'))
  return root.style.getPropertyValue('--keyboard')
}

it('tells how high an iPhone’s keyboard is, and puts the pushed page back', () => {
  vi.stubGlobal('scrollY', 241)
  expect(shown(369)).toBe('330px')
  expect(root).toHaveAttribute('data-keyboard')
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  expect(shown(699)).toBe('')
  expect(root).not.toHaveAttribute('data-keyboard')
})

it('takes neither a browser’s bar nor a zoomed page for a keyboard', () => {
  expect(shown(640)).toBe('')
  expect(shown(350, 2)).toBe('')
  expect(window.scrollTo).not.toHaveBeenCalled()
})
