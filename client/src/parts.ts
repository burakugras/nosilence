// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the start does without (ADR 0187): pages other than Home, the settings,
 * and what opens beside or over the page. Not the quick switcher: what is typed
 * right after Ctrl+K belongs in it (ADR 0136).
 */
import { pages } from './pages'
import { later } from './ui/later'

export const CommunityMain = later(() => pages.communityMain().then((m) => m.CommunityMain))
export const CommunitySidebar = later(() =>
  pages.communitySidebar().then((m) => m.CommunitySidebar),
)
export const MembersColumn = later(() => pages.membersColumn().then((m) => m.MembersColumn))
export const ConversationPage = later(() => pages.conversation().then((m) => m.ConversationPage))
export const FriendsPage = later(() => pages.friends().then((m) => m.FriendsPage))
export const InboxPanel = later(() => import('./inbox/InboxPanel').then((m) => m.InboxPanel))
export const SearchPanel = later(() => import('./search/SearchPanel').then((m) => m.SearchPanel))
export const SavedPanel = later(() => import('./saved/SavedPanel').then((m) => m.SavedPanel))
export const MediaPanel = later(() => import('./media/MediaPanel').then((m) => m.MediaPanel))
export const EventsDialog = later(() =>
  import('./communities/events/EventsDialog').then((m) => m.EventsDialog),
)
export const CreateOrJoin = later(() =>
  import('./communities/CreateOrJoin').then((m) => m.CreateOrJoin),
)
export const InviteDialog = later(() =>
  import('./communities/InviteDialog').then((m) => m.InviteDialog),
)
export const UserSettingsDialog = later(() =>
  import('./settings/UserSettingsDialog').then((m) => m.UserSettingsDialog),
)
export const CommunitySettingsDialog = later(() =>
  import('./communities/CommunitySettingsDialog').then((m) => m.CommunitySettingsDialog),
)
export const HelpDialog = later(() => import('./help/HelpDialog').then((m) => m.HelpDialog))
export const ShortcutsDialog = later(() =>
  import('./shortcuts/ShortcutsDialog').then((m) => m.ShortcutsDialog),
)

/** The parts of the page at `path`, which main.tsx has asked for, made ready to draw. */
export function readyPageOf(path: string) {
  const needed = path.startsWith('/c/')
    ? [CommunitySidebar, CommunityMain, MembersColumn]
    : path.startsWith('/messages/')
      ? [ConversationPage]
      : path === '/friends'
        ? [FriendsPage]
        : []
  for (const part of needed) part.ahead()
}
