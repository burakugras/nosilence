// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { closeDialog, openCommunitySettings } from '../settings/settingsDialog'
import { Dialog } from '../ui/Modal'
import { useCommunity } from './communityContext'
import { InviteFriends } from './InviteFriends'
import { LIFETIMES, USES } from './inviteChoices'
import { DEFAULT_HOURS, DEFAULT_USES, makeLink, readyLink, type Made } from './inviteLinks'

/**
 * "Invite people" (ADR 0099): the friends who can be invited (ADR 0199), and
 * a link ready to copy for everyone else. How
 * long it lasts and how often it can be used fold under "Change"; the full
 * list of invites stays in the community's settings.
 */
export function InviteDialog() {
  const { t } = useTranslation()
  const { community } = useCommunity()
  const [link, setLink] = useState<Made>()
  const [changing, setChanging] = useState(false)
  const [hours, setHours] = useState(DEFAULT_HOURS)
  const [maxUses, setMaxUses] = useState<number | null>(DEFAULT_USES)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState<string>()

  async function make(h: number, uses: number | null) {
    setMessage(undefined)
    setCopied(false)
    try {
      setLink(await makeLink(community.id, h, uses))
      setChanging(false)
    } catch (e) {
      setMessage(failure(e))
    }
  }

  const failure = (e: unknown) =>
    e instanceof ApiError ? e.message : t('communities.couldNotCreateTheInvite')

  // A link is made as the dialog opens, unless one from this session still works.
  useEffect(() => {
    let live = true
    readyLink(community.id)
      .then((next) => {
        if (!live) return
        setLink(next)
        setHours(next.hours)
        setMaxUses(next.maxUses)
      })
      .catch(
        (e: unknown) =>
          live &&
          setMessage(e instanceof ApiError ? e.message : t('communities.couldNotCreateTheInvite')),
      )
    return () => {
      live = false
    }
  }, [community.id, t])

  const lifetime = LIFETIMES.find((l) => l.hours === (link?.hours ?? hours))?.label
  const shownUses = link ? link.maxUses : maxUses
  const usesLabel =
    shownUses === null
      ? t('communities.anyNumberOfUses')
      : USES.find((u) => u.value === shownUses)?.label

  return (
    <Dialog title={t('communities.inviteTo', { name: community.name })} onClose={closeDialog}>
      <div className="invite-dialog">
        <InviteFriends />
        <h3 className="invite-or">{t('communities.orShareALink')}</h3>
        <div className="invite-link-row">
          <input
            readOnly
            value={link?.url ?? ''}
            placeholder={t('communities.makingALink')}
            aria-label={t('communities.inviteLink')}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            disabled={!link}
            onClick={() =>
              link && void navigator.clipboard?.writeText(link.url).then(() => setCopied(true))
            }
          >
            {copied ? t('communities.linkCopied') : t('communities.copyLink')}
          </button>
        </div>
        <p className="muted invite-terms" role="status">
          {link && t('communities.inviteTerms', { lifetime, uses: usesLabel })}{' '}
          {link && !changing && (
            <button type="button" className="link-button" onClick={() => setChanging(true)}>
              {t('communities.change')}
            </button>
          )}
        </p>
        {changing && (
          <form
            className="invite-change"
            aria-label={t('communities.newInvite')}
            onSubmit={(e) => {
              e.preventDefault()
              void make(hours, maxUses)
            }}
          >
            <label>
              {t('communities.expiresAfter')}
              <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                {LIFETIMES.map((l) => (
                  <option key={l.hours} value={l.hours}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('communities.canBeUsed')}
              <select
                value={maxUses ?? ''}
                onChange={(e) => setMaxUses(e.target.value === '' ? null : Number(e.target.value))}
              >
                {USES.map((u) => (
                  <option key={u.value ?? 'none'} value={u.value ?? ''}>
                    {u.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="secondary">
              {t('communities.makeANewLink')}
            </button>
          </form>
        )}
        <FormMessage reserve={false} text={message} />
        <p className="invite-foot">
          <button
            type="button"
            className="link-button"
            onClick={() => openCommunitySettings(community.id, 'invites')}
          >
            {t('communities.manageInvites')}
          </button>
        </p>
      </div>
    </Dialog>
  )
}
