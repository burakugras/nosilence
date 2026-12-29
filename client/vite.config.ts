// SPDX-License-Identifier: AGPL-3.0-only
/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { cspPlugin } from './csp.ts'
import { startFiles } from './start.ts'
import { visionPlugin } from './vision.ts'

// `--mode desktop` builds the client for the Tauri app (desktop/): its own output
// folder and port, and the server URL from .env.desktop (no proxy: the app calls
// the API on its origin, as it will in production).
export default defineConfig(({ mode }) => {
  const start = startFiles(mode !== 'desktop')
  return {
    // The web build gets a Content Security Policy; the desktop app has its own
    // (desktop/tauri.conf.json), which Tauri adds itself.
    plugins: [
      react(),
      visionPlugin(),
      start.plugin,
      ...(mode === 'desktop' ? [] : [cspPlugin(loadEnv(mode, '.', 'VITE_').VITE_CSP_CONNECT)]),
    ],
    server: {
      // Loopback only, like the Docker services in infra/.
      host: '127.0.0.1',
      ...(mode === 'desktop' ? { port: 5174, strictPort: true } : {}),
      // Same-origin API calls during development: no CORS setup needed.
      proxy: {
        '/api': 'http://127.0.0.1:4000',
        // Real-time gateway (WebSocket); the browser's Origin is passed on for the server's check.
        '/socket': { target: 'ws://127.0.0.1:4000', ws: true },
      },
    },
    build: {
      outDir: mode === 'desktop' ? 'dist-desktop' : 'dist',
      // The LiveKit SDK is one ~600 kB chunk; it is loaded lazily when joining a room.
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: {
            includeDependenciesRecursively: false,
            groups: [{ name: start.groupOf }],
          },
        },
      },
      // Fonts and scripts (audio worklets) stay files: inlined as data: URLs the
      // CSP would refuse them (ADR 0149).
      assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf|m?js)$/.test(file) ? false : undefined),
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test-setup.ts'],
    },
  }
})
