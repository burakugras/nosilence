// SPDX-License-Identifier: AGPL-3.0-only

/** Between tries, ms: a connection gone for a moment is back by then. */
const WAITS = [500, 2000]

/** Loads code, asking again when it did not come (ADR 0183). */
export async function loadCode<T>(load: () => Promise<T>): Promise<T> {
  for (const wait of WAITS) {
    try {
      return await load()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return load()
}
