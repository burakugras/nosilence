// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { emitUserEventForTests } from '../gateway/userLive'
import { useModerationChanges } from './moderationChanges'

it("loads a moderators' list again when it changed in this community (ADR 0215)", () => {
  const load = vi.fn()
  renderHook(() => useModerationChanges('c1', load))
  const tell = (event: Parameters<typeof emitUserEventForTests>[0], payload: unknown) =>
    act(() => emitUserEventForTests(event, payload))
  tell('moderation_changed', { community_id: 'c2' })
  tell('notify', { community_id: 'c1' })
  expect(load).not.toHaveBeenCalled()
  tell('moderation_changed', { community_id: 'c1' })
  tell('reports_changed', { community_id: 'c1' })
  // Back online: whatever was missed.
  tell('joined', {})
  expect(load).toHaveBeenCalledTimes(3)
})
