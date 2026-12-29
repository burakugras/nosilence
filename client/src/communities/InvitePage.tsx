// SPDX-License-Identifier: AGPL-3.0-only
import { LoadFailed } from '../ui/LoadFailed'
import { useTranslation } from 'react-i18next'
import { isDesktop } from '../platform'
import { desktopInviteLink } from './inviteLink'
import { useCallback, useEffect, useState } from 'react'
import { acceptInvite, previewInvite, type InvitePreview } from '../api/communities'
import { InviteCard } from './InviteCard'
import { ApiError, isRefusal } from '../api/http'
import { FormMessage } from '../components/Field'
import { EmptyState } from '../ui/EmptyState'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { refreshCommunities } from './communityList'

/** Opened from an invite link: /invite?token=... (signed-in users only). */
export function InvitePage({ token }: { token: string | null }) {
  const { t } = useTranslation()
  // Without a token there is nothing to check: start in the invalid state.
  const [community, setCommunity] = useState<InvitePreview | null | undefined>(
    token ? undefined : null,
  )
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  // Invalid only when the server says so (ADR 0185).
  const [unheard, setUnheard] = useState(false)
  const load = useCallback(() => {
    if (!token) return
    previewInvite(token)
      .then(setCommunity)
      .catch((e: unknown) => (isRefusal(e) ? setCommunity(null) : setUnheard(true)))
  }, [token])
  useEffect(load, [load])

  async function accept() {
    if (!token) return
    setBusy(true)
    try {
      const joined = await acceptInvite(token)
      // The rail shows the new community.
      await refreshCommunities()
      navigate(`/c/${joined.id}`, { replace: true })
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotJoin'))
      setBusy(false)
    }
  }

  if (community === undefined && unheard) return <LoadFailed again={load} />
  if (community === undefined)
    return (
      <section className="invite-page">
        <p role="status">{t('communities.checkingTheInvite')}</p>
      </section>
    )
  if (community === null) {
    return (
      <EmptyState>
        <p role="alert">{t('communities.thisInviteIsInvalidHas')}</p>
        <Link to="/">{t('communities.backToYourCommunities')}</Link>
      </EmptyState>
    )
  }

  // The same card as before signing in (ADR 0077), with the choice.
  return (
    <section className="invite-page">
      <InviteCard community={community}>
        <div className="invite-actions">
          <button type="button" disabled={busy} onClick={() => void accept()}>
            {busy ? t('communities.joining') : t('communities.join2', { name: community.name })}
          </button>
          <Link to="/">{t('communities.notNow')}</Link>
        </div>
      </InviteCard>
      {/* The desktop app opens the same invite, and asks again (ADR 0018). */}
      {!isDesktop && token && (
        <p className="muted">
          {t('communities.haveTheDesktopApp')}{' '}
          <a href={desktopInviteLink(token)}>{t('communities.openThisInviteThere')}</a>.
        </p>
      )}
      <FormMessage text={message} />
    </section>
  )
}
