// SPDX-License-Identifier: AGPL-3.0-only
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  closeDialog,
  openCommunitySettings,
  openUserSettings,
  useOpenDialog,
} from './settingsDialog'

const now = () => renderHook(() => useOpenDialog()).result.current

describe('settings open where they were left (ADR 0103)', () => {
  it('the user settings: Voice and video at first, then the last section', () => {
    openUserSettings()
    expect(now()).toEqual({ kind: 'user', section: 'voice' })
    openUserSettings('appearance')
    closeDialog()
    openUserSettings()
    expect(now()).toEqual({ kind: 'user', section: 'appearance' })
  })

  it('a community: its own last section, else the first given', () => {
    openCommunitySettings('c1')
    expect(now()).toMatchObject({ communityId: 'c1', section: 'overview' })
    openCommunitySettings('c1', 'bans')
    openCommunitySettings('c2', undefined, 'members')
    expect(now()).toMatchObject({ communityId: 'c2', section: 'members' })
    openCommunitySettings('c1')
    expect(now()).toMatchObject({ communityId: 'c1', section: 'bans' })
  })
})
