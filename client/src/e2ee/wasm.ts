// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The end-to-end encryption WebAssembly module (built from `client/mls` by
 * `npm run build:mls`): MLS for voice (ADR 0007), account keys and the vault
 * (ADR 0029). Fetched on first use, once.
 */
type Module = typeof import('./mls-pkg/nosilence_mls.js')

let ready: Promise<Module> | undefined

export function loadWasm(): Promise<Module> {
  ready ??= import('./mls-pkg/nosilence_mls.js').then(async (m) => {
    await m.default()
    return m
  })
  return ready
}
