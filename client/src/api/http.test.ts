// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest'
import { askAgainForTests } from './again'
import { ApiError, isRefusal, request } from './http'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('request', () => {
  it('sends JSON with the same-origin cookie and returns the body', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(200, { ok: true }))

    await expect(request('/api/x', { method: 'POST', body: { a: 1 }, fetchFn })).resolves.toEqual({
      ok: true,
    })

    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('/api/x')
    expect(init.credentials).toBe('same-origin')
    expect(init.headers['content-type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ a: 1 })
  })

  it('always sends a JSON body on state-changing requests (CSRF rule)', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    await request('/api/session', { method: 'DELETE', fetchFn })
    const [, init] = fetchFn.mock.calls[0]
    expect(init.headers['content-type']).toBe('application/json')
    expect(init.body).toBe('{}')
  })

  it('sends no body and no content type on GET', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(200, {}))
    await request('/api/me', { fetchFn })
    const [, init] = fetchFn.mock.calls[0]
    expect(init.body).toBeUndefined()
    expect(init.headers['content-type']).toBeUndefined()
  })

  it('turns error responses into ApiError with status and field errors', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(json(422, { errors: { email: ['has already been taken'] } }))

    const error = (await request('/api/accounts', { method: 'POST', fetchFn }).catch(
      (e: unknown) => e,
    )) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(422)
    expect(error.field('email')).toBe('has already been taken')
  })

  it('uses the server message when there is one', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(401, { error: 'wrong email or password' }))
    await expect(request('/api/session', { method: 'POST', fetchFn })).rejects.toThrow(
      'wrong email or password',
    )
  })

  it('reports an unreachable server with status 0', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const error = (await request('/api/me', { fetchFn }).catch((e: unknown) => e)) as ApiError
    expect(error.status).toBe(0)
    expect(error.message).toMatch(/Could not connect/)
  })
})

describe('an answer that is none (ADR 0185)', () => {
  it('a page in the place of JSON is no connection, not an empty answer', async () => {
    const page = new Response('<html>Sign in to this network</html>', { status: 200 })
    await expect(
      request('/api/friends', { fetchFn: vi.fn().mockResolvedValue(page) }),
    ).rejects.toMatchObject({ status: 0 })
    const cut = new Response('{"friends":[', { status: 200 })
    await expect(
      request('/api/friends', { fetchFn: vi.fn().mockResolvedValue(cut) }),
    ).rejects.toMatchObject({ status: 0 })
  })

  it('no body at all is fine, and an error page keeps its status', async () => {
    const made = new Response('', { status: 201 })
    await expect(
      request('/api/x', { method: 'POST', fetchFn: vi.fn().mockResolvedValue(made) }),
    ).resolves.toEqual({})
    const down = new Response('<html>502</html>', { status: 502 })
    await expect(
      request('/api/x', { fetchFn: vi.fn().mockResolvedValue(down) }),
    ).rejects.toMatchObject({ status: 502 })
  })

  it('does not wait for ever', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('{}'))
    await request('/api/x', { fetchFn })
    expect(fetchFn.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})

describe('asking again (ADR 0185)', () => {
  const down = () => new Response('', { status: 503 })
  it('reads again when the server was away for a moment, and gives up after three', async () => {
    askAgainForTests([1, 1])
    try {
      const back = vi
        .fn()
        .mockResolvedValueOnce(down())
        .mockRejectedValueOnce(new TypeError('no network'))
        .mockResolvedValue(json(200, { ok: true }))
      await expect(request('/api/x', { fetchFn: back })).resolves.toEqual({ ok: true })
      expect(back).toHaveBeenCalledTimes(3)

      const away = vi.fn().mockImplementation(async () => down())
      await expect(request('/api/x', { fetchFn: away })).rejects.toMatchObject({ status: 503 })
      expect(away).toHaveBeenCalledTimes(3)
    } finally {
      askAgainForTests([])
    }
  })

  it('asks again for a change that happens once (ADR 0196)', async () => {
    askAgainForTests([1, 1])
    try {
      const fetchFn = vi
        .fn()
        .mockRejectedValueOnce(new TypeError('gone'))
        .mockResolvedValue(new Response('{"message":1}', { status: 201 }))
      const answer = await request('/api/x', { method: 'POST', body: {}, once: true, fetchFn })
      expect(answer).toEqual({ message: 1 })
      expect(fetchFn).toHaveBeenCalledTimes(2)
    } finally {
      askAgainForTests([])
    }
  })

  it('never sends a change twice, and takes a no at once', async () => {
    askAgainForTests([1, 1])
    try {
      const away = vi.fn().mockImplementation(async () => down())
      await expect(request('/api/x', { method: 'POST', fetchFn: away })).rejects.toThrow()
      expect(away).toHaveBeenCalledTimes(1)
      const no = vi.fn().mockResolvedValue(json(404, { error: 'not found' }))
      await expect(request('/api/x', { fetchFn: no })).rejects.toThrow()
      expect(no).toHaveBeenCalledTimes(1)
    } finally {
      askAgainForTests([])
    }
  })

  it('tells a no from having heard nothing', () => {
    for (const s of [401, 403, 404, 422]) expect(isRefusal(new ApiError('', s))).toBe(true)
    for (const s of [0, 408, 429, 500, 503]) expect(isRefusal(new ApiError('', s))).toBe(false)
    expect(isRefusal(new Error('x'))).toBe(false)
  })
})
