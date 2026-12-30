// SPDX-License-Identifier: AGPL-3.0-only
/** A message's words as the word filter reads them: its text, and a poll's options. */
export const filterText = (m: { text: string; poll?: { choices?: string[] } | null }) =>
  [m.text, ...(m.poll?.choices ?? [])].join('\n')
