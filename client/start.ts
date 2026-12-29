// SPDX-License-Identifier: AGPL-3.0-only
import type { Plugin } from 'vite'

const CHAT = [
  'communities/CommunityMain.tsx',
  'communities/CommunitySidebar.tsx',
  'communities/MembersColumn.tsx',
  'social/ConversationPage.tsx',
]

/**
 * The files of the app's start (ADR 0187). Everything start.tsx needs at once
 * goes into one file (`groupOf`, for the bundler): what it shares with the
 * later parts would otherwise become dozens of small ones. The page asks for
 * that file, and on the web for who is signed in, before any code runs.
 */
export function startFiles(web: boolean) {
  let atStart = new Set<string>()
  let inChat = new Set<string>()

  const plugin: Plugin = {
    name: 'nosilence-start',
    apply: 'build',
    buildEnd(error) {
      if (error) return
      const ids = [...this.getModuleIds()]
      const reach = (file: string) => {
        const first = ids.find((id) => id.replaceAll('\\', '/').endsWith(`/src/${file}`))
        if (!first) throw new Error(`${file} is not part of the build`)
        const found = new Set<string>()
        const queue = [first]
        while (queue.length) {
          const id = queue.pop()!
          if (found.has(id)) continue
          found.add(id)
          queue.push(...(this.getModuleInfo(id)?.importedIds ?? []))
        }
        return found
      }
      // What main.tsx needs itself stays with it: it must not wait for the rest.
      const first = reach('main.tsx')
      atStart = new Set([...reach('start.tsx')].filter((id) => !first.has(id)))
      // A channel and a conversation are mostly the same code: one file too.
      inChat = new Set(
        CHAT.flatMap((file) => [...reach(file)]).filter((id) => !first.has(id) && !atStart.has(id)),
      )
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle }) => {
        const start = Object.values(bundle ?? {}).find((f) => f.name === 'start')
        if (start?.type !== 'chunk') throw new Error('no start file')
        const link = (attrs: Record<string, string | boolean>) => ({
          tag: 'link',
          attrs: { crossorigin: true, ...attrs },
          injectTo: 'head' as const,
        })
        // Nothing is drawn before main.tsx has set the theme: a light window
        // began dark (ADR 0188). It is small, and first in line.
        const first = '<script type="module"'
        if (!html.includes(first)) throw new Error('no script in the page')
        const tags = [
          ...[start.fileName, ...start.imports]
            .filter((file) => !html.includes(`/${file}"`))
            .map((file) => link({ rel: 'modulepreload', href: `/${file}` })),
          ...(web ? [link({ rel: 'preload', as: 'fetch', href: '/api/me' })] : []),
        ]
        return { html: html.replace(first, `${first} blocking="render"`), tags }
      },
    },
  }
  return {
    plugin,
    groupOf: (id: string) => (atStart.has(id) ? 'start' : inChat.has(id) ? 'chat' : null),
  }
}
