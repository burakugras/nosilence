// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
import type { Member, Role } from '../api/communities'

const RANK: Record<Role, number> = { owner: 3, moderator: 2, member: 1 }

/** A role as a sentence shows it. */
export const roleLabel = (role: Role) => t(`communities.role_${role}`)

/** True if `actor` may act on someone with `target` role (ADR 0012). */
export const outranks = (actor: Role, target: Role) => RANK[actor] > RANK[target]

/** What is asked before removing someone; a moderator's links go too (ADR 0213). */
export const removalText = (m: Member) => {
  const ask = t('communities.removeFromThisCommunity', { displayName: m.display_name })
  return m.role === 'moderator' ? `${ask} ${t('communities.theirLinksStop')}` : ask
}

/** The members choice `index` may offer: not the ones picked in other choices. */
export function choosable<T extends { user_id: string }>(
  members: T[],
  picks: string[],
  index: number,
): T[] {
  return members.filter((m) => !picks.some((p, j) => j !== index && p === m.user_id))
}
