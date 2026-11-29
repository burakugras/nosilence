// SPDX-License-Identifier: AGPL-3.0-only
/** "Today 20:14", "Yesterday 20:14", or the date and time. */
export function when(iso: string) {
  const date = new Date(iso)
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const days = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return `Today ${time}`
  if (days === 1) return `Yesterday ${time}`
  return `${date.toLocaleDateString()} ${time}`
}
