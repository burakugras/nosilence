// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The help's list of what the app does (ADR 0137): each feature in a line or
 * two, found by its words, and where one can be opened (a settings section,
 * a page, the shortcuts) a way to go there.
 */
import { t } from '../i18n'
import type { Role } from '../api/communities'
import type { IconName } from '../ui/Icon'
import type { UserSettingsSection } from '../settings/settingsDialog'
import { fold } from '../switcher/match'

export type Group = 'messages' | 'voice' | 'communities' | 'account'

export type Action =
  | { kind: 'user'; section: UserSettingsSection }
  /** A section of the open community's settings, for its owner (or moderators). */
  | { kind: 'community'; section: string; role: 'owner' | 'moderator' }
  | { kind: 'page'; path: string }
  | { kind: 'shortcuts' }

export type Feature = { id: string; group: Group; icon: IconName; action?: Action }

export const GROUPS: Group[] = ['messages', 'voice', 'communities', 'account']

export const FEATURES: Feature[] = [
  { id: 'formatting', group: 'messages', icon: 'edit' },
  { id: 'replies', group: 'messages', icon: 'thread' },
  { id: 'polls', group: 'messages', icon: 'poll' },
  { id: 'voiceMessages', group: 'messages', icon: 'mic' },
  { id: 'gifs', group: 'messages', icon: 'smile' },
  { id: 'scheduled', group: 'messages', icon: 'clock' },
  { id: 'saved', group: 'messages', icon: 'bookmark' },
  { id: 'mediaGallery', group: 'messages', icon: 'picture' },
  { id: 'onAPhone', group: 'messages', icon: 'phone' },
  { id: 'search', group: 'messages', icon: 'search' },
  { id: 'mentions', group: 'messages', icon: 'at' },
  {
    id: 'linkPreviews',
    group: 'messages',
    icon: 'forward',
    action: { kind: 'user', section: 'privacy' },
  },
  {
    id: 'voiceSettings',
    group: 'voice',
    icon: 'headphones',
    action: { kind: 'user', section: 'voice' },
  },
  { id: 'calls', group: 'voice', icon: 'phone', action: { kind: 'page', path: '/messages' } },
  { id: 'screenShare', group: 'voice', icon: 'screen' },
  { id: 'smallStage', group: 'voice', icon: 'enlarge' },
  { id: 'watchTogether', group: 'voice', icon: 'play' },
  { id: 'whiteboard', group: 'voice', icon: 'eraser' },
  { id: 'soundboard', group: 'voice', icon: 'music' },
  { id: 'clips', group: 'voice', icon: 'clip' },
  { id: 'away', group: 'voice', icon: 'moon', action: { kind: 'user', section: 'voice' } },
  {
    id: 'invite',
    group: 'communities',
    icon: 'invite',
    action: { kind: 'community', section: 'invites', role: 'moderator' },
  },
  { id: 'events', group: 'communities', icon: 'calendar' },
  { id: 'lookingForGroup', group: 'communities', icon: 'gamepad' },
  {
    id: 'communityLook',
    group: 'communities',
    icon: 'image',
    action: { kind: 'community', section: 'overview', role: 'owner' },
  },
  {
    id: 'channels',
    group: 'communities',
    icon: 'hash',
    action: { kind: 'community', section: 'channels', role: 'owner' },
  },
  {
    id: 'announcements',
    group: 'communities',
    icon: 'megaphone',
    action: { kind: 'community', section: 'channels', role: 'owner' },
  },
  {
    id: 'roles',
    group: 'communities',
    icon: 'people',
    action: { kind: 'community', section: 'members', role: 'owner' },
  },
  {
    id: 'autoModeration',
    group: 'communities',
    icon: 'shield',
    action: { kind: 'community', section: 'automod', role: 'moderator' },
  },
  {
    id: 'customEmoji',
    group: 'communities',
    icon: 'star',
    action: { kind: 'community', section: 'emoji', role: 'moderator' },
  },
  {
    id: 'webhooks',
    group: 'communities',
    icon: 'plug',
    action: { kind: 'community', section: 'webhooks', role: 'moderator' },
  },
  {
    id: 'statistics',
    group: 'communities',
    icon: 'chart',
    action: { kind: 'community', section: 'stats', role: 'owner' },
  },
  { id: 'catchUp', group: 'account', icon: 'home', action: { kind: 'page', path: '/' } },
  { id: 'profile', group: 'account', icon: 'edit', action: { kind: 'user', section: 'profile' } },
  {
    id: 'appearance',
    group: 'account',
    icon: 'sun',
    action: { kind: 'user', section: 'appearance' },
  },
  { id: 'language', group: 'account', icon: 'chat', action: { kind: 'user', section: 'language' } },
  { id: 'pinnedPlaces', group: 'account', icon: 'pin' },
  {
    id: 'notifications',
    group: 'account',
    icon: 'bell',
    action: { kind: 'user', section: 'notifications' },
  },
  { id: 'games', group: 'account', icon: 'gamepad', action: { kind: 'user', section: 'games' } },
  { id: 'security', group: 'account', icon: 'lock', action: { kind: 'user', section: 'security' } },
  { id: 'verify', group: 'account', icon: 'shield', action: { kind: 'user', section: 'identity' } },
  { id: 'shortcuts', group: 'account', icon: 'keyboard', action: { kind: 'shortcuts' } },
]

export const titleOf = (f: Feature) =>
  t(`help.features.${f.id}.title` as 'help.features.formatting.title')
export const textOf = (f: Feature) =>
  t(`help.features.${f.id}.text` as 'help.features.formatting.text')
const wordsOf = (f: Feature) => t(`help.features.${f.id}.words` as 'help.features.formatting.words')

/** Whether the user may take a community action where they are now. */
export function mayOpen(action: Action | undefined, role: Role | undefined) {
  if (!action) return false
  if (action.kind !== 'community') return true
  if (!role) return false
  return action.role === 'owner' ? role === 'owner' : role !== 'member'
}

/**
 * The features for `query`: every word typed found in the title, the text
 * or the extra words (letters without their marks, as the switcher). Titles
 * that hold a word come first.
 */
export function findFeatures(query: string): Feature[] {
  const words = fold(query.toLowerCase()).split(/\s+/).filter(Boolean)
  if (words.length === 0) return FEATURES
  const scored: [Feature, number][] = []
  for (const f of FEATURES) {
    const title = fold(titleOf(f).toLowerCase())
    const all = `${title} ${fold(textOf(f).toLowerCase())} ${fold(wordsOf(f).toLowerCase())}`
    if (!words.every((w) => all.includes(w))) continue
    scored.push([f, words.filter((w) => title.includes(w)).length])
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([f]) => f)
}
