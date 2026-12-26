// SPDX-License-Identifier: AGPL-3.0-only
import type { Plugin } from 'vite'

/**
 * The web client's Content Security Policy (ADR 0149), the same as the
 * desktop app's (desktop/tauri.conf.json): scripts only from the app (and
 * WebAssembly for MLS), no plugins, no other base or form target, frames only
 * for YouTube embeds. `connect` lists where the app may talk to besides its
 * own origin: LiveKit and file storage (and its own blob: URLs, which it
 * reads back with fetch).
 */
export function webCsp(connect: string[]): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: mediastream:",
    'frame-src https://www.youtube-nocookie.com',
    ["connect-src 'self' blob:", ...connect].join(' '),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

/** The local LiveKit and storage (infra/), until hosting is chosen. */
export const localServices = [
  'http://127.0.0.1:7880',
  'ws://127.0.0.1:7880',
  'http://127.0.0.1:8333',
]

/** `VITE_CSP_CONNECT`'s origins, or the local services when it is unset. */
export function connectFrom(env: string | undefined): string[] {
  return env?.trim() ? env.trim().split(/\s+/) : localServices
}

/**
 * Puts the policy in the built index.html as a meta tag. Builds only: the
 * development server's React refresh needs an inline script.
 * `VITE_CSP_CONNECT` (space separated) replaces the local services.
 */
export function cspPlugin(connectEnv: string | undefined): Plugin {
  const connect = connectFrom(connectEnv)
  return {
    name: 'nosilence-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: webCsp(connect) },
        injectTo: 'head-prepend',
      },
    ],
  }
}
