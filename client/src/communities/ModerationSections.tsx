// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { Icon, type IconName } from '../ui/Icon'
import { paceLabel } from '../automod/slowMode'
import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { listBans, moderationLog, unban, type Ban, type LogEntry } from '../api/moderation'
import { FormMessage } from '../components/Field'
import { formatDateTime } from '../ui/dates'

const who = (p: { display_name: string | null; username: string | null }) =>
  p.display_name
    ? p.username
      ? `${p.display_name} (@${p.username})`
      : p.display_name
    : 'Deleted user'

/** The community's bans, with unbanning (ADR 0034). */
export function BansSection({ communityId }: { communityId: string }) {
  const [bans, setBans] = useState<Ban[]>()
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()

  const load = useCallback(() => {
    listBans(communityId)
      .then(setBans)
      .catch(() => setNotice({ text: 'Could not load the bans.', kind: 'error' }))
  }, [communityId])
  useEffect(load, [load])

  async function lift(b: Ban) {
    if (!window.confirm(`Unban ${b.user.display_name}? They can join again with an invite.`)) return
    try {
      await unban(communityId, b.user.id)
      setNotice({ text: `${b.user.display_name} is unbanned.`, kind: 'info' })
      load()
    } catch (e) {
      setNotice({
        text: e instanceof ApiError ? e.message : 'Could not unban. Please try again.',
        kind: 'error',
      })
    }
  }

  return (
    <>
      <p className="muted">
        Banned people cannot join again with an invite. A ban is tied to the account.
      </p>
      <FormMessage text={notice?.text} kind={notice?.kind} />
      {bans === undefined ? (
        <Skeleton kind="people" rows={3} />
      ) : bans.length === 0 ? (
        <p className="muted">Nobody is banned.</p>
      ) : (
        <ul className="plain-list moderation-list" aria-label="Bans">
          {bans.map((b) => (
            <li key={b.user.id}>
              <span className="moderation-entry">
                <span>{who(b.user)}</span>
                <span className="muted">
                  {formatDateTime(b.banned_at)}
                  {b.banned_by && ` · by ${b.banned_by}`}
                  {b.reason && ` · ${b.reason}`}
                </span>
              </span>
              <button type="button" className="link-button" onClick={() => void lift(b)}>
                Unban
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** One line of the log, as a sentence. */
/** Each kind of entry's icon and colour in the log (ADR 0055). */
const LOG_LOOK: Record<
  LogEntry['action'],
  { icon: IconName; tone: 'danger' | 'warn' | 'accent' | 'calm' }
> = {
  remove: { icon: 'leave', tone: 'danger' },
  ban: { icon: 'shield', tone: 'danger' },
  unban: { icon: 'shield', tone: 'calm' },
  timeout: { icon: 'clock', tone: 'warn' },
  end_timeout: { icon: 'clock', tone: 'calm' },
  resolve_report: { icon: 'flag', tone: 'accent' },
  slow_mode: { icon: 'clock', tone: 'calm' },
  word_filter: { icon: 'shield', tone: 'calm' },
}

function sentence(e: LogEntry) {
  const actor = e.actor ?? 'Deleted user'
  const target = who(e.target)
  switch (e.action) {
    case 'remove':
      return `${actor} removed ${target}`
    case 'ban': {
      const n = e.details.deleted_messages ?? 0
      return `${actor} banned ${target}${n ? ` and deleted ${n} ${n === 1 ? 'message' : 'messages'}` : ''}`
    }
    case 'unban':
      return `${actor} unbanned ${target}`
    case 'timeout':
      return `${actor} timed out ${target}${e.details.until ? ` until ${formatDateTime(e.details.until)}` : ''}`
    case 'end_timeout':
      return `${actor} removed the timeout of ${target}`
    case 'resolve_report': {
      const n = e.details.reports ?? 1
      const done = {
        dismissed: 'no action',
        deleted: 'message deleted',
        timed_out: 'timed out',
        banned: 'banned',
      }[e.details.resolution ?? 'dismissed']
      return `${actor} reviewed ${n === 1 ? 'a report' : `${n} reports`} about ${target}: ${done}`
    }
    case 'slow_mode':
      return e.details.seconds
        ? `${actor} set slow mode in ${e.details.channel} to ${paceLabel(e.details.seconds)}`
        : `${actor} turned off slow mode in ${e.details.channel}`
    case 'word_filter':
      return e.details.on
        ? `${actor} changed the word filter`
        : `${actor} turned off the word filter`
  }
}

/** Who removed, banned or timed out whom, and reviewed reports, for moderators and the owner (ADR 0034, 0053). */
export function ModerationLogSection({ communityId }: { communityId: string }) {
  const [log, setLog] = useState<{ entries: LogEntry[]; kept_days: number }>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    moderationLog(communityId)
      .then(setLog)
      .catch(() => setError('Could not load the log.'))
  }, [communityId])

  return (
    <>
      <p className="muted">
        Removals, bans, timeouts, reviewed reports and automatic moderation changes, kept for{' '}
        {log?.kept_days ?? 90} days. Only moderators and the owner see this.
      </p>
      <FormMessage reserve={false} text={error} />
      {log === undefined ? (
        !error && <Skeleton kind="lines" rows={4} />
      ) : log.entries.length === 0 ? (
        <p className="muted">Nothing yet.</p>
      ) : (
        <ul className="plain-list moderation-list" aria-label="Moderation log">
          {log.entries.map((e) => (
            <li key={e.id} className="log-row">
              <span className={`log-icon ${LOG_LOOK[e.action].tone}`} aria-hidden="true">
                <Icon name={LOG_LOOK[e.action].icon} />
              </span>
              <span className="moderation-entry">
                <span>{sentence(e)}</span>
                <span className="log-meta">
                  <span>{formatDateTime(e.at)}</span>
                  {e.reason && <span className="log-reason">{e.reason}</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
