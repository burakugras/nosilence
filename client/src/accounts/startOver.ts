// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Loads the app afresh at `path` (ADR 0096): after a sign-out nothing the last
 * account had open (a dialog, a panel, a draft) is left for the next one.
 */
export function startOver(path: string) {
  window.location.replace(path)
}
