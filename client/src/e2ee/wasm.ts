// SPDX-License-Identifier: AGPL-3.0-only
import { loadCode } from '../loadCode'

/**
 * The end-to-end encryption WebAssembly module (built from `client/mls` by
 * `npm run build:mls`): MLS for voice (ADR 0007), account keys and the vault
 * (ADR 0029). Fetched on first use, once. One that does not come is asked for
 * again and never kept: no message opens without it (ADR 0216).
 */
type Module = typeof import('./mls-pkg/nosilence_mls.js')

let ready: Promise<Module> | undefined

export function loadWasm(): Promise<Module> {
  ready ??= loadCode(async () => {
    const m = await import('./mls-pkg/nosilence_mls.js')
    await m.default()
    return m
  })
  ready.catch(() => (ready = undefined))
  return ready
}
