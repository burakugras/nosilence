// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Awaited } from '../ui/Awaited'
import { EmptyState } from '../ui/EmptyState'
import { createInvite, listInvites, revokeInvite, type Invite } from '../api/communities'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { copyText } from '../ui/copyText'
import { formatDateTime } from '../ui/dates'
import { LIFETIMES, USES } from './inviteChoices'
import { useKeptState } from '../data/useKeptState'
import { useModerationChanges } from './moderationChanges'

/** Owner only: time-limited, use-limited invite links. */
/** "Used 1 of 5 times", or "Used once, no limit": "1 use" read as a
 *  one-use link (ADR 0146). */
const uses = (n: number, max: number | null) =>
  max ? t('communities.usedOf', { n, max }) : t('communities.usedCount', { count: n })

export function InvitesSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const [invites, setInvites] = useKeptState<Invite[]>(`invites:${communityId}`)
  const [failed, setFailed] = useState(false)
  const [hours, setHours] = useState(168)
  const [maxUses, setMaxUses] = useState<number | null>(5)
  const [link, setLink] = useState<string>()
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState<string>()

  const load = useCallback(() => {
    listInvites(communityId)
      .then((list) => {
        setInvites(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [communityId, setInvites])

  useEffect(load, [load])
  useModerationChanges(communityId, load)

  async function create(event: FormEvent) {
    event.preventDefault()
    setMessage(undefined)
    try {
      const { url } = await createInvite(communityId, {
        expires_in_hours: hours,
        max_uses: maxUses,
      })
      // The link is shown once: only its fingerprint is stored on the server.
      setLink(url)
      setCopied(false)
      load()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotCreateTheInvite'))
    }
  }

  async function revoke(id: string) {
    setMessage(undefined)
    try {
      await revokeInvite(id)
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotRevokeTheInvite'))
    }
    load()
  }

  return (
    <>
      <h3 className="visually-hidden">{t('communities.invites')}</h3>
      <form className="stack-form" onSubmit={create} aria-label={t('communities.newInvite')}>
        <label htmlFor="invite-lifetime">{t('communities.expiresAfter')}</label>
        <select
          id="invite-lifetime"
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
        >
          {LIFETIMES.map((l) => (
            <option key={l.hours} value={l.hours}>
              {l.label}
            </option>
          ))}
        </select>
        <label htmlFor="invite-uses">{t('communities.canBeUsed')}</label>
        <select
          id="invite-uses"
          value={maxUses ?? ''}
          onChange={(e) => setMaxUses(e.target.value === '' ? null : Number(e.target.value))}
        >
          {USES.map((u) => (
            <option key={u.value ?? 'none'} value={u.value ?? ''}>
              {u.label}
            </option>
          ))}
        </select>
        <button type="submit">{t('communities.createInviteLink')}</button>
        <FormMessage text={message} />
      </form>

      {link && (
        <div className="invite-link" role="status">
          <p>{t('communities.shareThisLinkShownOnly')}</p>
          <div className="invite-link-row">
            <input
              readOnly
              value={link}
              aria-label={t('communities.inviteLink')}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="secondary"
              onClick={async () => (await copyText(link)) && setCopied(true)}
            >
              {copied ? t('communities.linkCopied') : t('communities.copyLink')}
            </button>
          </div>
        </div>
      )}

      {invites && failed && (
        <FormMessage reserve={false} text={t('communities.couldNotLoadInvites')} />
      )}
      {!invites && (
        <Awaited failed={failed} again={load} kind="lines" rows={2} className="compact" />
      )}
      {invites?.length === 0 && (
        <EmptyState className="compact">
          <p>{t('communities.noActiveInvites')}</p>
        </EmptyState>
      )}
      {invites && invites.length > 0 && (
        <>
          <p className="muted invite-note">{t('communities.invitesShownOnce')}</p>
          <ul className="plain-list" aria-label={t('communities.activeInvites')}>
            {invites.map((i) => (
              <li key={i.id}>
                <span>
                  {t('communities.expires', {
                    value: formatDateTime(i.expires_at),
                    value2: uses(i.uses, i.max_uses),
                  })}
                </span>
                <button type="button" className="link-button" onClick={() => void revoke(i.id)}>
                  {t('communities.revoke')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
