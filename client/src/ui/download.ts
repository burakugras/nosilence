// SPDX-License-Identifier: AGPL-3.0-only
/** Opens the "save as" of the browser (or the desktop app) for a file made here. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
