// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { t } from '../i18n'
import { useTranslation } from 'react-i18next'
import { Awaited } from '../ui/Awaited'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/http'
import { listReports, resolveReport, type Report, type Resolution } from '../api/reports'
import { FormMessage } from '../components/Field'
import { useCommunity } from '../communities/communityContext'
import { useModerationChanges } from '../communities/moderationChanges'
import { ModerationPopover } from '../communities/ModerationPopover'
import { outranks } from '../communities/roles'
import { openSealed } from '../keys/sealedMessages'
import { navigate } from '../router'
import { when } from '../communities/when'
import { categoryLabel } from './categories'
import { confirmAction } from '../ui/confirm'
import { useKeptState } from '../data/useKeptState'

/** Reports about the same message or member, shown and settled together. */
type Group = { key: string; first: Report; reports: Report[] }

const keyOf = (r: Report) =>
  r.kind === 'message'
    ? `message:${(r.message && r.message.id) ?? r.id}`
    : `member:${r.target?.id ?? r.id}`

function grouped(reports: Report[]): Group[] {
  const groups = new Map<string, Group>()
  for (const r of reports) {
    const key = r.status === 'open' ? keyOf(r) : r.id
    const g = groups.get(key)
    if (g) g.reports.push(r)
    else groups.set(key, { key, first: r, reports: [r] })
  }
  return [...groups.values()]
}

const name = (p: Report['target']) => p?.display_name ?? t('reports.deletedUser')

const done = (resolution: Resolution) => t(`reports.done_${resolution}`)

/** What was reported, opened on this device: null while opening, false if it cannot be. */
type Opened = { text: string; files: number } | false

/**
 * The community's reports (ADR 0053), for moderators and the owner: what was
 * reported, by whom and why, and what to do about it. A message report shows
 * the message as it was when reported, opened here with the community's key.
 */
export function ReportsSection({ list = listReports, resolve = resolveReport }) {
  const { t } = useTranslation()
  const { community, channels, members, membersReady, myRole } = useCommunity()
  const [status, setStatus] = useState<'open' | 'closed'>('open')
  const [reports, setReports] = useKeptState<Report[]>(`reports:${community.id}:${status}`)
  const [opened, setOpened] = useState<Record<string, Opened>>({})
  const asked = useRef(new Set<string>())
  // Which of the two lists did not come.
  const [failed, setFailed] = useState<'open' | 'closed'>()
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const [moderating, setModerating] = useState<{
    group: Group
    kind: 'timeout' | 'ban'
    anchor: HTMLElement
  }>()

  const load = useCallback(() => {
    list(community.id, status)
      .then((all) => {
        setReports(all)
        setFailed(undefined)
      })
      .catch(() => setFailed(status))
  }, [community.id, status, list, setReports])
  useEffect(load, [load])
  useModerationChanges(community.id, load)

  // Each reported message, opened with the community's key.
  useEffect(() => {
    for (const r of reports ?? []) {
      const m = r.message
      if (!m || !m.ciphertext || !m.channel_id || asked.current.has(r.id)) continue
      asked.current.add(r.id)
      openSealed({ kind: 'community', id: community.id }, m.channel_id, {
        ciphertext: m.ciphertext,
        key_version: m.key_version ?? undefined,
      })
        .catch(() => null)
        .then((inside) =>
          setOpened((all) => ({
            ...all,
            [r.id]: inside ? { text: inside.text, files: inside.files.length } : false,
          })),
        )
    }
  }, [reports, community.id])

  async function settle(group: Group, resolution: Resolution) {
    try {
      await resolve(community.id, group.first.id, resolution)
      setNotice({
        text: t('reports.theReportersAreToldIt', { value: done(resolution) }),
        kind: 'info',
      })
      load()
    } catch (e) {
      setNotice({
        text: e instanceof ApiError ? e.message : t('reports.somethingWentWrongPleaseTry'),
        kind: 'error',
      })
    }
  }

  const groups = reports && grouped(reports)

  return (
    <>
      <p className="muted">{t('reports.whatMembersReportedToThe')}</p>
      <div
        className="segmented report-tabs"
        role="radiogroup"
        aria-label={t('reports.reportsToShow')}
      >
        {(['open', 'closed'] as const).map((s) => (
          <label key={s} className={status === s ? 'on' : undefined}>
            <input
              type="radio"
              name="report-status"
              checked={status === s}
              onChange={() => {
                setStatus(s)
                setReports(undefined)
              }}
            />
            {s === 'open' ? t('reports.waiting') : t('reports.closed')}
          </label>
        ))}
      </div>
      <FormMessage reserve={false} text={notice?.text} kind={notice?.kind} />
      {groups && failed === status && (
        <FormMessage reserve={false} text={t('reports.couldNotLoadTheReports')} />
      )}
      {groups === undefined ? (
        <Awaited
          failed={failed === status}
          again={load}
          kind="lines"
          rows={3}
          className="compact"
        />
      ) : groups.length === 0 ? (
        <EmptyState className="compact">
          <p>{status === 'open' ? t('reports.nothingWaiting') : t('reports.noClosedReports')}</p>
        </EmptyState>
      ) : (
        <ul className="plain-list report-list" aria-label={t('reports.reports')}>
          {groups.map((g) => {
            const r = g.first
            const m = r.message || undefined
            const target = r.target && members.find((x) => x.user_id === r.target?.id)
            const channel = m?.channel_id && channels.find((c) => c.id === m.channel_id)
            const content = opened[r.id]
            const canAct = target && outranks(myRole, target.role)
            // Who left first can still be banned (ADR 0213).
            const canBan = canAct || (membersReady && r.target && !target)
            return (
              <li key={g.key} className="report-card">
                <div className="report-subject">
                  <strong>
                    {r.kind === 'message'
                      ? t('reports.messageBy', { value: name(r.target) })
                      : name(r.target)}
                  </strong>
                  <span className="muted">
                    {r.kind === 'member'
                      ? t('reports.member')
                      : [channel && `#${channel.name}`, m?.inserted_at && when(m.inserted_at)]
                          .filter(Boolean)
                          .join(' · ')}
                  </span>
                </div>
                {m && (
                  <blockquote className="report-quote">
                    {content === undefined ? (
                      <span className="muted">{t('reports.opening')}</span>
                    ) : content === false ? (
                      <span className="muted">{t('reports.thisMessageCannotBeOpened')}</span>
                    ) : (
                      <>
                        {content.text && <span className="report-text">{content.text}</span>}
                        {content.files > 0 && (
                          <span className="muted">
                            {t('reports.files', { count: content.files })}
                          </span>
                        )}
                      </>
                    )}
                    {!m.exists && (
                      <span className="muted report-gone">{t('reports.deletedSince')}</span>
                    )}
                  </blockquote>
                )}
                <ul className="plain-list report-reasons" aria-label={t('reports.reportedBy')}>
                  {g.reports.map((x) => (
                    <li key={x.id}>
                      <span className="report-category">{categoryLabel(x.category)}</span>
                      <span>
                        {x.note && <q>{x.note}</q>}{' '}
                        <span className="muted">
                          {x.category === 'word_filter'
                            ? t('reports.caughtBySApp', { value: name(x.reporter) })
                            : name(x.reporter)}{' '}
                          · {when(x.at)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {r.status === 'closed' ? (
                  <p className="muted report-done">
                    {done(r.resolution ?? 'dismissed')}
                    {r.resolved_by && t('reports.by', { resolvedBy: r.resolved_by })}
                    {r.resolved_at && ` · ${when(r.resolved_at)}`}
                  </p>
                ) : (
                  <div className="report-actions">
                    {m?.exists && m.id && m.channel_id && (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() =>
                          navigate(
                            `/c/${community.id}/${m.channel_id}?m=${m.id}` +
                              (m.thread_id ? `&t=${m.thread_id}` : ''),
                          )
                        }
                      >
                        {t('reports.goToMessage')}
                      </button>
                    )}
                    <span className="spacer" />
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void settle(g, 'dismissed')}
                    >
                      {t('reports.close')}
                    </button>
                    {m?.exists && (
                      <button
                        type="button"
                        className="quiet-danger"
                        onClick={async () => {
                          const text = t('reports.deleteThisMessageBy', { value: name(r.target) })
                          if (await confirmAction(text, t('reports.deleteMessage')))
                            void settle(g, 'deleted')
                        }}
                      >
                        {t('reports.deleteMessage')}
                      </button>
                    )}
                    {canAct && (
                      <button
                        type="button"
                        className="quiet-danger"
                        aria-haspopup="dialog"
                        onClick={(e) =>
                          setModerating({ group: g, kind: 'timeout', anchor: e.currentTarget })
                        }
                      >
                        {t('reports.timeOut')}
                      </button>
                    )}
                    {canBan && (
                      <button
                        type="button"
                        className="quiet-danger"
                        aria-haspopup="dialog"
                        onClick={(e) =>
                          setModerating({ group: g, kind: 'ban', anchor: e.currentTarget })
                        }
                      >
                        {t('reports.ban')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {moderating &&
        (() => {
          const target = moderating.group.first.target
          const member =
            members.find((x) => x.user_id === target?.id) ??
            (target && { user_id: target.id, display_name: target.display_name })
          return (
            member && (
              <ModerationPopover
                kind={moderating.kind}
                communityId={community.id}
                member={member}
                anchor={moderating.anchor}
                onClose={() => setModerating(undefined)}
                onDone={() =>
                  void settle(moderating.group, moderating.kind === 'ban' ? 'banned' : 'timed_out')
                }
              />
            )
          )
        })()}
    </>
  )
}
