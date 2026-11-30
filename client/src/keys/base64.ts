// SPDX-License-Identifier: AGPL-3.0-only
/** Bytes as standard Base64, the way the server sends and takes them. */
export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
