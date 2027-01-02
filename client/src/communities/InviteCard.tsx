// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useState, type ReactNode } from 'react'
import { previewInvite, type InvitePreview } from '../api/communities'
import { isRefusal } from '../api/http'
import { CommunityMark } from '../ui/CommunityMark'
import { takeInvite } from './pendingInvite'

/** Who invites you: the community's mark and name (ADR 0077). */
export function InviteCard({
  community,
  children,
}: {
  community: InvitePreview
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="invite-card">
      <CommunityMark
        id={community.id}
        color={community.color}
        image={community.image}
        size="large"
      />
      <h2 className="invite-what">
        <span className="invite-kicker">{t('communities.youAreInvitedTo')}</span>{' '}
        <span className="invite-name">{community.name}</span>
      </h2>
      {children}
    </div>
  )
}

/**
 * The invite above the sign-in and sign-up forms. An invite that no longer
 * works says so, and is not kept.
 */
export function SignedOutInvite({ token }: { token: string }) {
  const { t } = useTranslation()
  const [community, setCommunity] = useState<InvitePreview | null>()
  useEffect(() => {
    let live = true
    previewInvite(token)
      .then((c) => live && setCommunity(c))
      .catch((e: unknown) => {
        // Not heard: it is kept, and used after signing in.
        if (!live || !isRefusal(e)) return
        setCommunity(null)
        takeInvite()
      })
    return () => {
      live = false
    }
  }, [token])

  if (community === undefined) return null
  if (community === null)
    return (
      <p className="form-message invite-gone" role="alert">
        {t('communities.thisInviteIsInvalidHas')}
      </p>
    )
  return (
    <InviteCard community={community}>
      <p className="invite-next">{t('communities.signInOrCreateAn')}</p>
    </InviteCard>
  )
}
