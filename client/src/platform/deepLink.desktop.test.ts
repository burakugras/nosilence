// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, expect, it, vi } from 'vitest'

const links = vi.hoisted(() => ({
  current: ['nosilence://invite/first'] as string[] | null,
  opened: (_urls: string[]) => {},
}))
vi.mock('@tauri-apps/plugin-deep-link', () => ({
  getCurrent: async () => links.current,
  onOpenUrl: async (then: (urls: string[]) => void) => {
    links.opened = then
    return () => {}
  },
}))

/** The page starting anew in the same window. */
async function start() {
  vi.resetModules()
  ;(window as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {}
  const { onDeepLink } = await import('./index')
  const followed = vi.fn()
  links.opened = undefined as never
  onDeepLink(followed)
  await vi.waitFor(() => expect(links.opened).toBeDefined())
  return followed
}
beforeEach(() => sessionStorage.clear())

// ADR 0207: signing out starts the page anew, and the invite that opened the
// app was followed again, for whoever signed in next.
it('follows the link that opened the app once, and any opened later', async () => {
  expect(await start()).toHaveBeenCalledWith('nosilence://invite/first')
  const again = await start()
  expect(again).not.toHaveBeenCalled()

  // The same link opened once more by the user is followed.
  links.opened(['nosilence://invite/first'])
  expect(again).toHaveBeenCalledTimes(1)

  links.opened(['nosilence://invite/second'])
  links.current = ['nosilence://invite/second']
  expect(await start()).not.toHaveBeenCalled()
})
