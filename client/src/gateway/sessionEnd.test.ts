// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'

const ticket = vi.hoisted(() => vi.fn())
vi.mock('../api/messages', () => ({ fetchSocketTicket: ticket }))
const sockets = vi.hoisted(() => [] as { disconnect: () => void }[])
vi.mock('phoenix', () => ({
  Presence: class {},
  Socket: class {
    disconnect = vi.fn()
    onError() {}
    onOpen() {}
    onClose() {}
    connect() {}
    constructor() {
      sockets.push(this)
    }
    channel = () => ({
      on: () => {},
      join: () => ({ receive: () => {} }),
      leave: () => {},
      push: () => {},
    })
  },
}))
import { onSessionEnd, openUserTopic } from './phoenixGateway'

beforeEach(() => void (sockets.length = 0))

it.each([
  ['the server knows no session', () => Promise.reject(new ApiError('x', 401)), true],
  ['someone else is signed in', () => Promise.resolve({ token: 't', user_id: 'u2' }), true],
  ['the ticket is for them', () => Promise.resolve({ token: 't', user_id: 'u1' }), false],
  ['an older server does not say whose it is', () => Promise.resolve({ token: 't' }), false],
  ['the server is away', () => Promise.reject(new ApiError('x', 503)), false],
])('the session ends here when %s (ADR 0193)', async (_what, answer, ends) => {
  ticket.mockImplementation(answer)
  const ended = vi.fn()
  const stop = onSessionEnd('u1', ended)
  const close = openUserTopic('u1', () => {})
  await new Promise((r) => setTimeout(r, 0))
  expect(ended).toHaveBeenCalledTimes(ends ? 1 : 0)
  if (ends) expect(sockets[0].disconnect).toHaveBeenCalled()
  close()
  stop()
})
