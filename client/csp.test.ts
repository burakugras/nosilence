// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { connectFrom, cspPlugin, localServices, webCsp } from './csp.ts'

describe('web CSP', () => {
  it('runs only the app, loads no plugins and talks only to its services', () => {
    const policy = webCsp(['https://media.example', 'wss://media.example'])
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
    expect(policy).not.toContain("'unsafe-eval'")
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/)
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("base-uri 'self'")
    expect(policy).toContain("connect-src 'self' blob: https://media.example wss://media.example")
  })

  it('is added to builds only, for VITE_CSP_CONNECT or the local services', () => {
    expect(cspPlugin(undefined).apply).toBe('build')
    expect(connectFrom(undefined)).toEqual(localServices)
    expect(connectFrom('  ')).toEqual(localServices)
    expect(connectFrom(' https://a.example  wss://a.example ')).toEqual([
      'https://a.example',
      'wss://a.example',
    ])
  })
})
