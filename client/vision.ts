// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

/** Where the app serves them: the version in the path, so a new one is fetched anew. */
export const VISION_PATH = 'vision-0.10.14'
const FILES = {
  'vision_wasm_internal.js': 'text/javascript',
  'vision_wasm_internal.wasm': 'application/wasm',
}

/**
 * MediaPipe's WebAssembly (the blurred background, ADR 0171) as files of the
 * app. The library loads them by name from one folder, by default from a
 * public CDN: here they come from the app itself, so nobody outside learns of
 * a call. The build without SIMD is left out; every browser we support has it.
 */
export function visionPlugin(): Plugin {
  const require = createRequire(import.meta.url)
  const folder = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm')
  return {
    name: 'nosilence-vision',
    configureServer(server) {
      server.middlewares.use(`/${VISION_PATH}`, (req, res, next) => {
        const name = req.url?.slice(1).split('?')[0] ?? ''
        if (!(name in FILES)) return next()
        res.setHeader('Content-Type', FILES[name as keyof typeof FILES])
        res.end(readFileSync(join(folder, name)))
      })
    },
    generateBundle() {
      for (const name of Object.keys(FILES))
        this.emitFile({
          type: 'asset',
          fileName: `${VISION_PATH}/${name}`,
          source: readFileSync(join(folder, name)),
        })
    },
  }
}
