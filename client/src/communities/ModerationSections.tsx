// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { Awaited } from '../ui/Awaited'
import { Icon, type IconName } from '../ui/Icon'
import { paceLabel } from '../automod/slowMode'
import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { listBans, moderationLog, unban, type Ban, type LogEntry } from '../api/moderation'
import { FormMessage } from '../components/Field'
import { when, whenAhead } from './when'
import { confirmAction } from '../ui/confirm'
import { useKeptState } from '../data/useKeptState'
import { useModerationChanges } from './moderationChanges'

const who = (p: { display_name: string | null; username: string | null }) =>
  p.display_name
    ? p.username
      ? `${p.display_name} (@${p.username})`
      : p.display_name
    : t('communities.deletedUser')

/** The community's bans, with unbanning (ADR 0034). */
export function BansSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const [bans, setBans] = useKeptState<Ban[]>(`bans:${communityId}`)
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    listBans(communityId)
      .then((list) => {
        setBans(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [communityId, setBans])
  useEffect(load, [load])
  useModerationChanges(communityId, load)

  async function lift(b: Ban) {
    const text = t('communities.unbanTheyCanJoinAgain', { displayName: b.user.display_name })
    if (!(await confirmAction(text, t('ui.unbanIt'), { danger: false }))) return
    try {
      await unban(communityId, b.user.id)
      setNotice({
        text: t('communities.isUnbanned', { displayName: b.user.display_name }),
        kind: 'info',
      })
      load()
    } catch (e) {
      setNotice({
        text: e instanceof ApiError ? e.message : t('communities.couldNotUnbanPleaseTry'),
        kind: 'error',
      })
    }
  }

  return (
    <>
      <p className="muted">{t('communities.bannedPeopleCannotJoinAgain')}</p>
      {/* Only when there is something to say: an empty slot here stood between
          the text and the list (ADR 0091). */}
      <FormMessage reserve={false} text={notice?.text} kind={notice?.kind} />
      {bans && failed && (
        <FormMessage reserve={false} text={t('communities.couldNotLoadTheBans')} />
      )}
      {bans === undefined ? (
        <Awaited failed={failed} again={load} kind="people" rows={3} className="compact" />
      ) : bans.length === 0 ? (
        <EmptyState className="compact">
          <p>{t('communities.nobodyIsBanned')}</p>
        </EmptyState>
      ) : (
        <ul className="plain-list moderation-list" aria-label={t('communities.bans')}>
          {bans.map((b) => (
            <li key={b.user.id}>
              <span className="moderation-entry">
                <span>{who(b.user)}</span>
                <span className="muted">
                  {when(b.banned_at)}
                  {b.banned_by && t('communities.by', { bannedBy: b.banned_by })}
                  {b.reason && ` · ${b.reason}`}
                </span>
              </span>
              <button type="button" className="link-button" onClick={() => void lift(b)}>
                {t('communities.unban')}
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
  webhook: { icon: 'plug', tone: 'accent' },
}

function sentence(e: LogEntry) {
  const actor = e.actor ?? t('communities.deletedUser')
  const target = who(e.target)
  switch (e.action) {
    case 'remove':
      return t('communities.removed', { actor, target })
    case 'ban': {
      const n = e.details.deleted_messages ?? 0
      return n
        ? t('communities.bannedAndDeleted', { actor, target, count: n })
        : t('communities.banned', { actor, target })
    }
    case 'unban':
      return t('communities.unbanned', { actor, target })
    case 'timeout':
      return e.details.until
        ? t('communities.timedOutUntilLog', {
            actor,
            target,
            value: whenAhead(e.details.until),
          })
        : t('communities.timedOutLog', { actor, target })
    case 'end_timeout':
      return t('communities.removedTheTimeoutOf', { actor, target })
    case 'resolve_report': {
      const n = e.details.reports ?? 1
      const done = t(`communities.resolution_${e.details.resolution ?? 'dismissed'}`)
      return t('communities.reviewedReports', { actor, target, done, count: n })
    }
    case 'slow_mode':
      return e.details.seconds
        ? t('communities.setSlowModeInTo', {
            actor,
            channel: e.details.channel,
            value: paceLabel(e.details.seconds),
          })
        : t('communities.turnedOffSlowModeIn', { actor, channel: e.details.channel })
    case 'word_filter':
      return e.details.on
        ? t('communities.changedTheWordFilter', { actor })
        : t('communities.turnedOffTheWordFilter', { actor })
    case 'webhook': {
      const what = { actor, name: e.details.name, channel: e.details.channel }
      if (e.details.change === 'renewed') return t('communities.renewedWebhook', what)
      if (e.details.change === 'deleted') return t('communities.deletedWebhook', what)
      return t('communities.createdWebhook', what)
    }
  }
}

/** Who removed, banned or timed out whom, and reviewed reports, for moderators and the owner (ADR 0034, 0053). */
export function ModerationLogSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const [log, setLog] = useKeptState<{ entries: LogEntry[]; kept_days: number }>(
    `moderation-log:${communityId}`,
  )
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    moderationLog(communityId)
      .then((all) => {
        setLog(all)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [communityId, setLog])
  useEffect(load, [load])
  useModerationChanges(communityId, load)

  return (
    <>
      <p className="muted">{t('communities.logIntro', { count: log?.kept_days ?? 90 })}</p>
      {log && failed && <FormMessage reserve={false} text={t('communities.couldNotLoadTheLog')} />}
      {log === undefined ? (
        <Awaited failed={failed} again={load} kind="lines" rows={4} className="compact" />
      ) : log.entries.length === 0 ? (
        <EmptyState className="compact">
          <p>{t('communities.nothingYet')}</p>
        </EmptyState>
      ) : (
        <ul className="plain-list moderation-list" aria-label={t('communities.moderationLog')}>
          {log.entries.map((e) => (
            <li key={e.id} className="log-row">
              <span className={`log-icon ${LOG_LOOK[e.action].tone}`} aria-hidden="true">
                <Icon name={LOG_LOOK[e.action].icon} />
              </span>
              <span className="moderation-entry">
                <span>{sentence(e)}</span>
                <span className="log-meta">
                  <span>{when(e.at)}</span>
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
