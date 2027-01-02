// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import type { Member } from '../api/communities'
import { ApiError } from '../api/http'
import { ban, timeOut, type DeleteMessages } from '../api/moderation'
import { FormMessage } from '../components/Field'
import { whenAhead } from './when'
import { Popover } from '../ui/Popover'
import { TIMEOUTS } from './timeouts'

const DELETE_OPTIONS: DeleteMessages[] = ['none', '1h', '24h', '7d']

/**
 * Timing out or banning a member (ADR 0034), next to where it was chosen: the
 * member card or the members list. A reason is optional; only moderators and
 * the owner see it, in the moderation log.
 */
export function ModerationPopover({
  kind,
  communityId,
  member,
  anchor,
  side = 'left',
  onClose,
  onDone,
}: {
  kind: 'timeout' | 'ban'
  communityId: string
  /** A member, or someone who left (ADR 0213). */
  member: Pick<Member, 'user_id' | 'display_name'> & Partial<Member>
  anchor: HTMLElement
  side?: 'left' | 'below'
  onClose: () => void
  /** After it worked, with a line to show. */
  onDone?: (text: string) => void
}) {
  const { t } = useTranslation()
  const [seconds, setSeconds] = useState(600)
  const [remove, setRemove] = useState<DeleteMessages>('none')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const name = member.display_name

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const why = reason.trim() || undefined
      if (kind === 'ban') {
        await ban(communityId, member.user_id, { reason: why, delete_messages: remove })
        onDone?.(t('communities.isBanned', { name }))
      } else {
        const until = await timeOut(communityId, member.user_id, seconds, why)
        onDone?.(
          t('communities.isTimedOutUntil', {
            name,
            value: until ? whenAhead(until) : t('communities.nowLower'),
          }),
        )
      }
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('communities.somethingWentWrongPleaseTry'))
      setBusy(false)
    }
  }

  return (
    <Popover
      anchor={anchor}
      side={side}
      label={kind === 'ban' ? t('communities.ban3', { name }) : t('communities.timeOut3', { name })}
      className="moderation-menu"
      onClose={onClose}
    >
      <form className="stack-form" onSubmit={(e) => void submit(e)}>
        <header className="popover-header">
          <span className="popover-title">
            {kind === 'ban' ? t('communities.ban2') : t('communities.timeOut2')}
          </span>
          <span className="popover-subtitle">{name}</span>
        </header>
        <p className="muted moderation-hint">
          {kind === 'ban'
            ? t('communities.theyAreRemovedAndCannot')
            : t('communities.theyCanStillReadBut')}
          {/* Only moderators make such links (ADR 0213). */}
          {kind === 'ban' && member.role === 'moderator' && ` ${t('communities.theirLinksStop')}`}
        </p>
        {kind === 'timeout' ? (
          <label>
            {t('communities.forHowLong')}
            <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
              {TIMEOUTS.map((option) => (
                <option key={option.seconds} value={option.seconds}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            {t('communities.deleteTheirMessages')}
            <select value={remove} onChange={(e) => setRemove(e.target.value as DeleteMessages)}>
              {DELETE_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {t(`communities.deleteMessages_${o}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t('communities.reasonOptionalForModerators')}
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </label>
        <FormMessage reserve={false} text={error} />
        <div className="popover-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {t('communities.cancel')}
          </button>
          <button type="submit" className="danger" disabled={busy}>
            {kind === 'ban' ? t('communities.ban2') : t('communities.timeOut2')}
          </button>
        </div>
      </form>
    </Popover>
  )
}
