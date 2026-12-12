// SPDX-License-Identifier: AGPL-3.0-only
import { isDesktop } from '../platform'
import { desktopInviteLink } from './inviteLink'
import { useEffect, useState } from 'react'
import { acceptInvite, previewInvite, type InvitePreview } from '../api/communities'
import { InviteCard } from './InviteCard'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { navigate } from '../router'
import { refreshCommunities } from './communityList'

/** Opened from an invite link: /invite?token=... (signed-in users only). */
export function InvitePage({ token }: { token: string | null }) {
  // Without a token there is nothing to check: start in the invalid state.
  const [community, setCommunity] = useState<InvitePreview | null | undefined>(
    token ? undefined : null,
  )
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  useEffect(() => {
    if (!token) return
    previewInvite(token)
      .then(setCommunity)
      .catch(() => setCommunity(null))
  }, [token])

  async function accept() {
    if (!token) return
    setBusy(true)
    try {
      const joined = await acceptInvite(token)
      // The rail shows the new community.
      await refreshCommunities()
      navigate(`/c/${joined.id}`, { replace: true })
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'Could not join.')
      setBusy(false)
    }
  }

  if (community === undefined)
    return (
      <section className="invite-page">
        <p role="status">Checking the invite…</p>
      </section>
    )
  if (community === null) {
    return (
      <section className="invite-page">
        <h2>Invite</h2>
        <p role="alert">This invite is invalid, has expired or has been used up.</p>
        <Link to="/">Back to your communities</Link>
      </section>
    )
  }

  // The same card as before signing in (ADR 0077), with the choice.
  return (
    <section className="invite-page">
      <InviteCard community={community}>
        <div className="invite-actions">
          <button type="button" disabled={busy} onClick={() => void accept()}>
            {busy ? 'Joining…' : `Join ${community.name}`}
          </button>
          <Link to="/">Not now</Link>
        </div>
      </InviteCard>
      {/* The desktop app opens the same invite, and asks again (ADR 0018). */}
      {!isDesktop && token && (
        <p className="muted">
          Have the desktop app? <a href={desktopInviteLink(token)}>Open this invite there</a>.
        </p>
      )}
      <FormMessage text={message} />
    </section>
  )
}
