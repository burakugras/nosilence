// SPDX-License-Identifier: AGPL-3.0-only
/** Which settings window is open, and at which section (ADR 0016). */
import { useSyncExternalStore } from 'react'

export type UserSettingsSection =
  | 'profile'
  | 'voice'
  | 'notifications'
  | 'shortcuts'
  | 'games'
  | 'privacy'
  | 'identity'
  | 'appearance'
  | 'language'
  | 'security'
  | 'account'
  | 'about'

export type OpenDialog =
  | { kind: 'user'; section: UserSettingsSection }
  | { kind: 'community'; communityId: string; section: string }
  /** The quick invite (ADR 0099): a ready link to copy. */
  | { kind: 'invite'; communityId: string }
  | null

let open: OpenDialog = null
const listeners = new Set<() => void>()

function set(next: OpenDialog) {
  open = next
  listeners.forEach((l) => l())
}

// The section last looked at, for this session (ADR 0103): the settings open
// where they were left. The first time, Voice and video (the gear is next to
// the microphone) and a community's Overview.
let lastUser: UserSettingsSection = 'voice'
const lastCommunity = new Map<string, string>()

/** Opens the user's settings at `section`, or where they were last left. */
export function openUserSettings(section?: UserSettingsSection) {
  lastUser = section ?? lastUser
  set({ kind: 'user', section: lastUser })
}

/**
 * Opens a community's settings at `section`, or where they were last left,
 * else at `first`.
 */
export function openCommunitySettings(communityId: string, section?: string, first = 'overview') {
  const at = section ?? lastCommunity.get(communityId) ?? first
  lastCommunity.set(communityId, at)
  set({ kind: 'community', communityId, section: at })
}

/** Forgets where the settings were left (tests). */
export function forgetSettingsSections() {
  lastUser = 'voice'
  lastCommunity.clear()
}

export const openInvite = (communityId: string) => set({ kind: 'invite', communityId })

export const closeDialog = () => set(null)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useOpenDialog = () => useSyncExternalStore(subscribe, () => open)
