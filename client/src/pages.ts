// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pages whose code is a file of its own (ADR 0187). Nothing else is
 * imported here, not even React: main.tsx asks for a page before those come.
 */
export const pages = {
  communityMain: () => import('./communities/CommunityMain'),
  communitySidebar: () => import('./communities/CommunitySidebar'),
  membersColumn: () => import('./communities/MembersColumn'),
  conversation: () => import('./social/ConversationPage'),
  friends: () => import('./social/FriendsPage'),
}

/** Fetches the page at `path`, so that it is here when it is to be drawn. */
export function fetchPageOf(path: string) {
  const needed = path.startsWith('/c/')
    ? [pages.communitySidebar, pages.communityMain, pages.membersColumn]
    : path.startsWith('/messages/')
      ? [pages.conversation]
      : path === '/friends'
        ? [pages.friends]
        : []
  // What does not come is asked for again when it is shown.
  for (const load of needed) load().catch(() => undefined)
}
