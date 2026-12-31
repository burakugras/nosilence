// SPDX-License-Identifier: AGPL-3.0-only
import { inReadersLanguage } from '../communities/channelName'
import { request } from './http'
import { makeOnce } from './makeOnce'
import { rememberNames } from '../communities/names'

export type Role = 'owner' | 'moderator' | 'member'
export type CommunitySummary = {
  id: string
  name: string
  role: Role
  /** Its colour's name from the palette (ADR 0072); null: picked by its id. */
  color?: string | null
  /** Its picture's version (ADR 0159), or null: the mark shows. */
  picture?: number | null
  /** Unread messages from others in its text channels (the rail; up to 100). */
  unread?: number
  /** Unread messages that mention the user (up to 100). */
  mentions?: number
  /** How far each count goes: its newest message's `seq` (ADR 0175). */
  unread_to?: number | null
  mentions_to?: number | null
  /** Sound effects in its calls (ADR 0052); in the community's own details. */
  sound_effects?: boolean
  /** The word filter (ADR 0053), sealed with the community's key; null: none. */
  word_filter?: SealedFilter | null
  /** The welcome screen (ADR 0125), in the community's own details. */
  welcome?: string | null
  rules?: string[]
  /** The user went through it; until then, with rules, they read only. */
  onboarded?: boolean
}
/** A word list sealed with the community's key: only the members' apps read it. */
export type SealedFilter = { ciphertext: string; key_version: number }
/** A named group of channels, text and voice alike (ADR 0036). */
export type Category = { id: string; name: string }

/**
 * `category_id`: its category, or null (shown above all categories). Text and
 * voice channels alike hold messages (a voice channel's chat, ADR 0037).
 */
type ChannelBase = {
  id: string
  name: string
  category_id?: string | null
  unread?: number
  /** Unread messages that mention the user (ADR 0018). */
  mentions?: number
  /** How far each count goes: its newest message's `seq` (ADR 0175). */
  unread_to?: number | null
  mentions_to?: number | null
  /** Seconds a member waits between messages here (ADR 0053); 0: off. */
  slow_mode?: number
  /** Text channels: only moderators and the owner write here (ADR 0131). */
  announcement?: boolean
}
export type Channel =
  | (ChannelBase & { kind: 'voice'; capacity: number })
  | (ChannelBase & { kind: 'text'; capacity: null })
export type ChannelKind = Channel['kind']
export type Member = {
  user_id: string
  display_name: string
  username?: string | null
  /** Profile picture version (ADR 0017), or null. */
  avatar?: number | null
  role: Role
  /** A timeout's end (ADR 0034): reading only until then. */
  timed_out_until?: string | null
}
export type Invite = { id: string; expires_at: string; max_uses: number | null; uses: number }

export const listCommunities = async () =>
  (await request<{ communities: CommunitySummary[] }>('/api/communities')).communities

/** The owner sets the welcome text and rules (ADR 0125); blank rules are left out. */
export const saveWelcome = (communityId: string, welcome: string, rules: string[]) =>
  request<{ welcome: string | null; rules: string[] }>(`/api/communities/${communityId}/welcome`, {
    method: 'PUT',
    body: { welcome, rules },
  })

/** Through the welcome screen: the rules accepted, and the channels to mute. */
export const finishOnboarding = (communityId: string, muted: string[]) =>
  request<void>(`/api/communities/${communityId}/onboarding`, { method: 'POST', body: { muted } })

/** A new community's starting layout (ADR 0124); "blank" is a text and a voice channel. */
export type CommunityTemplate = 'blank' | 'gaming' | 'study' | 'friends'

export const createCommunity = async (name: string, template: CommunityTemplate = 'blank') =>
  (
    await makeOnce(['community', name, template], (client_id) =>
      request<{ community: { id: string; name: string } }>('/api/communities', {
        method: 'POST',
        body: { name, template, client_id },
        once: true,
      }),
    )
  ).community

/** A community, its starting names in the reader's language (ADR 0096). */
export const getCommunity = async (id: string) => {
  const found = await request<{
    community: CommunitySummary
    categories?: Category[]
    channels: Channel[]
  }>(`/api/communities/${id}`)
  return {
    ...found,
    categories: found.categories && inReadersLanguage(found.categories),
    channels: inReadersLanguage(found.channels),
  }
}

/** Turns sound effects in the community's calls on or off (owner only, ADR 0052). */
export const setSoundEffects = (id: string, on: boolean) =>
  request<{ community: { id: string; sound_effects: boolean } }>(`/api/communities/${id}`, {
    method: 'PATCH',
    body: { sound_effects: on },
  })

/** Sets the community's colour, or null for the one its id picks (owner only, ADR 0072). */
export const setCommunityColor = (id: string, color: string | null) =>
  request<{ community: { id: string; color: string | null } }>(`/api/communities/${id}`, {
    method: 'PATCH',
    body: { color },
  })

/** Sets the community's picture: a 256×256 WebP as Base64 (owner only, ADR 0159). */
export const setCommunityPicture = (id: string, webpBase64: string) =>
  request<{ community: { id: string; picture: number } }>(`/api/communities/${id}/picture`, {
    method: 'PUT',
    body: { image: webpBase64 },
  })

export const removeCommunityPicture = (id: string) =>
  request<{ community: { id: string; picture: null } }>(`/api/communities/${id}/picture`, {
    method: 'DELETE',
  })

/** Sets a channel's slow mode in seconds, 0 for off (moderators, ADR 0053). */
/** Makes a text channel an announcement channel, or an ordinary one (ADR 0131). Owner only. */
export const setAnnouncement = (channelId: string, on: boolean) =>
  request<{ channel: Channel }>(`/api/channels/${channelId}/announcement`, {
    method: 'PUT',
    body: { on },
  })

export const setSlowMode = (channelId: string, seconds: number) =>
  request<{ channel: Channel }>(`/api/channels/${channelId}/slow-mode`, {
    method: 'PUT',
    body: { seconds },
  })

/** Replaces the community's sealed word filter; null removes it (moderators, ADR 0053). */
export const putWordFilter = async (communityId: string, sealed: SealedFilter | null) =>
  (
    await request<{ word_filter: SealedFilter | null }>(
      `/api/communities/${communityId}/word-filter`,
      { method: 'PUT', body: sealed ?? { ciphertext: '' } },
    )
  ).word_filter

/** Renames a community (owner only). */
export const renameCommunity = (id: string, name: string) =>
  request<{ community: { id: string; name: string } }>(`/api/communities/${id}`, {
    method: 'PATCH',
    body: { name },
  })

export const deleteCommunity = (id: string) =>
  request<void>(`/api/communities/${id}`, { method: 'DELETE' })

export const leaveCommunity = (id: string) =>
  request<void>(`/api/communities/${id}/membership`, { method: 'DELETE' })

export const listMembers = async (id: string) => {
  const { members } = await request<{ members: Member[] }>(`/api/communities/${id}/members`)
  rememberNames(members)
  return members
}

export const removeMember = (id: string, userId: string) =>
  request<void>(`/api/communities/${id}/members/${userId}`, { method: 'DELETE' })

export const createChannel = async (
  id: string,
  /** `category_id`: "" for none; left out, the category of its kind's channels. */
  channel: { name: string; kind: ChannelKind; capacity?: number; category_id?: string },
) =>
  (
    await makeOnce(['channel', id, channel], (client_id) =>
      request<{ channel: Channel }>(`/api/communities/${id}/channels`, {
        method: 'POST',
        body: { ...channel, client_id },
        once: true,
      }),
    )
  ).channel

export const listInvites = async (id: string) =>
  (await request<{ invites: Invite[] }>(`/api/communities/${id}/invites`)).invites

export const createInvite = (
  id: string,
  options: { expires_in_hours?: number; max_uses?: number | null } = {},
) =>
  request<{ invite: Invite; url: string }>(`/api/communities/${id}/invites`, {
    method: 'POST',
    body: options,
  })

export const revokeInvite = (inviteId: string) =>
  request<void>(`/api/invites/${inviteId}`, { method: 'DELETE' })

// Invite tokens go in the request body, never in a URL path, so they stay out of logs.
/** What an invite shows, also before signing in (ADR 0077). */
export type InvitePreview = {
  id: string
  name: string
  color?: string | null
  /** Its picture (Base64 WebP), or null. */
  image?: string | null
}

export const previewInvite = async (token: string) =>
  (
    await request<{ community: InvitePreview }>('/api/invites/preview', {
      method: 'POST',
      body: { token },
    })
  ).community

export const acceptInvite = async (token: string) =>
  (
    await request<{ community: { id: string; name: string } }>('/api/invites/accept', {
      method: 'POST',
      body: { token },
    })
  ).community

// --- Community management (ADR 0012) ---

export const setRole = (communityId: string, userId: string, role: 'moderator' | 'member') =>
  request<void>(`/api/communities/${communityId}/members/${userId}`, {
    method: 'PATCH',
    body: { role },
  })

/** Disconnects someone from the community's voice channels (owner, moderators). */
export const disconnectVoice = (communityId: string, userId: string) =>
  request<void>(`/api/communities/${communityId}/voice/${userId}`, { method: 'DELETE' })

export const renameChannel = (channelId: string, name: string) =>
  request<void>(`/api/channels/${channelId}`, { method: 'PATCH', body: { name } })

export const deleteChannel = (channelId: string) =>
  request<void>(`/api/channels/${channelId}`, { method: 'DELETE' })

export const reorderChannels = (communityId: string, ids: string[]) =>
  request<void>(`/api/communities/${communityId}/channels/order`, {
    method: 'POST',
    body: { ids },
  })

// --- Categories and the channel list's order (ADR 0036). Owner only. ---

export const createCategory = async (communityId: string, name: string) =>
  (
    await makeOnce(['category', communityId, name], (client_id) =>
      request<{ category: Category }>(`/api/communities/${communityId}/categories`, {
        method: 'POST',
        body: { name, client_id },
        once: true,
      }),
    )
  ).category

export const renameCategory = (categoryId: string, name: string) =>
  request<void>(`/api/categories/${categoryId}`, { method: 'PATCH', body: { name } })

/** Its channels stay, above all categories. */
export const deleteCategory = (categoryId: string) =>
  request<void>(`/api/categories/${categoryId}`, { method: 'DELETE' })

/** The whole order: every category, and every channel with its category. */
export type Layout = {
  categories: string[]
  channels: { id: string; category_id: string | null }[]
}

export const setLayout = (communityId: string, layout: Layout) =>
  request<void>(`/api/communities/${communityId}/layout`, { method: 'PUT', body: layout })

export type Transfer = {
  id: string
  kind: 'voluntary' | 'account_deleted'
  status: 'offered' | 'deleting' | 'accepted' | 'declined'
  candidates: string[]
  current: number
  deadline: string
  delete_at: string | null
}

/** The open transfer, if any, and when the owner may start one (null: now). */
export type TransferState = { transfer: Transfer | null; handover_available_at: string | null }

export const getTransfer = (communityId: string) =>
  request<TransferState>(`/api/communities/${communityId}/ownership`)

/** Offers the community to up to three members, asked in this order. */
export const offerOwnership = (communityId: string, candidates: string[]) =>
  request<{ transfer: Transfer }>(`/api/communities/${communityId}/ownership`, {
    method: 'POST',
    body: { candidates },
  })

export const cancelTransfer = (communityId: string) =>
  request<void>(`/api/communities/${communityId}/ownership`, { method: 'DELETE' })

export type OwnershipOffer = {
  id: string
  community: { id: string; name: string }
  deadline: string
  kind: Transfer['kind']
}

export const listOffers = async () =>
  (await request<{ offers: OwnershipOffer[] }>('/api/ownership-offers')).offers

export const acceptOffer = (id: string) =>
  request<void>(`/api/ownership-offers/${id}/accept`, { method: 'POST' })

export const declineOffer = (id: string) =>
  request<void>(`/api/ownership-offers/${id}/decline`, { method: 'POST' })
