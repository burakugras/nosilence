// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import type { Member } from '../api/communities'
import { ApiError } from '../api/http'
import { ban, timeOut, type DeleteMessages } from '../api/moderation'
import { FormMessage } from '../components/Field'
import { formatDateTime } from '../ui/dates'
import { Popover } from '../ui/Popover'
import { TIMEOUTS } from './timeouts'

const DELETE_OPTIONS: { value: DeleteMessages; label: string }[] = [
  { value: 'none', label: "Don't delete any" },
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
]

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
  onClose,
  onDone,
}: {
  kind: 'timeout' | 'ban'
  communityId: string
  member: Member
  anchor: HTMLElement
  onClose: () => void
  /** After it worked, with a line to show. */
  onDone?: (text: string) => void
}) {
  const [seconds, setSeconds] = useState(600)
  const [remove, setRemove] = useState<DeleteMessages>('none')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const name = member.display_name

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const why = reason.trim() || undefined
      if (kind === 'ban') {
        await ban(communityId, member.user_id, { reason: why, delete_messages: remove })
        onDone?.(`${name} is banned.`)
      } else {
        const until = await timeOut(communityId, member.user_id, seconds, why)
        onDone?.(`${name} is timed out until ${until ? formatDateTime(until) : 'now'}.`)
      }
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setBusy(false)
    }
  }

  return (
    <Popover
      anchor={anchor}
      side="left"
      label={kind === 'ban' ? `Ban ${name}` : `Time out ${name}`}
      className="moderation-menu"
      onClose={onClose}
    >
      <form className="stack-form" onSubmit={(e) => void submit(e)}>
        <header className="popover-header">
          <span className="popover-title">{kind === 'ban' ? 'Ban' : 'Time out'}</span>
          <span className="popover-subtitle">{name}</span>
        </header>
        <p className="muted moderation-hint">
          {kind === 'ban'
            ? 'They are removed and cannot join again with an invite until you unban them.'
            : 'They can still read, but cannot write, react or join voice until it ends.'}
        </p>
        {kind === 'timeout' ? (
          <label>
            For how long
            <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
              {TIMEOUTS.map((t) => (
                <option key={t.seconds} value={t.seconds}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Delete their messages
            <select value={remove} onChange={(e) => setRemove(e.target.value as DeleteMessages)}>
              {DELETE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Reason (optional, for moderators)
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </label>
        <FormMessage reserve={false} text={error} />
        <div className="popover-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy}>
            {kind === 'ban' ? 'Ban' : 'Time out'}
          </button>
        </div>
      </form>
    </Popover>
  )
}
