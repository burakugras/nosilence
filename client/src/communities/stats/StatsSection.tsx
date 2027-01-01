// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cameAndWent } from './cameAndWent'
import { getStats, type CommunityStats } from '../../api/stats'
import { Awaited } from '../../ui/Awaited'
import { formatDate, formatDay } from '../../ui/dates'
import { Icon } from '../../ui/Icon'
import { BarChart } from './BarChart'
import { formatNumber, hoursOf, localDay } from './scale'

/**
 * A community's statistics, for its owner (ADR 0132): the last 30 days in
 * numbers. Nobody's messages are read; the server counts when and where.
 */
export function StatsSection({ communityId }: { communityId: string }) {
  const { t } = useTranslation()
  const [stats, setStats] = useState<CommunityStats>()
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let live = true
    getStats(communityId).then(
      (s) => live && setStats(s),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [communityId, tries])

  if (!stats)
    return (
      <Awaited
        failed={failed}
        again={() => setTries((n) => n + 1)}
        kind="cards"
        rows={4}
        label={t('stats.loading')}
        className="compact"
      />
    )

  const sum = (key: 'messages' | 'voice_minutes' | 'joined' | 'left') =>
    stats.days.reduce((n, d) => n + d[key], 0)
  const messages = sum('messages')
  const voice = sum('voice_minutes')
  const time = hoursOf(voice)
  const labels = stats.days.map((d) => formatDay(localDay(d.day)))
  const dayBars = (key: 'messages' | 'active' | 'voice_minutes') =>
    stats.days.map((d, i) => ({ key: d.day, label: labels[i], value: d[key] }))
  const dayTicks = [0, 14, stats.days.length - 1]
  const busiest = stats.hours.indexOf(Math.max(...stats.hours))
  const hour = (h: number) => `${String(h).padStart(2, '0')}:00`
  const aDay = Math.round(messages / stats.days.length)
  const quiet = messages === 0 && voice === 0

  return (
    <div className="stats">
      <p className="muted">{t('stats.theLast30Days')}</p>
      <div className="stat-tiles">
        <Tile
          label={t('stats.members')}
          value={stats.members}
          note={cameAndWent(sum('joined'), sum('left'))}
        />
        <Tile
          label={t('stats.activeMembers')}
          value={stats.active_7}
          note={t('stats.activeNote', { count: stats.active_30 })}
        />
        <Tile
          label={t('stats.messages')}
          value={messages}
          note={
            messages > 0 && aDay === 0 ? t('stats.underOneADay') : t('stats.aDay', { count: aDay })
          }
        />
        <Tile
          label={t('stats.timeInVoice')}
          value={time.value}
          unit={time.unit === 'h' ? t('stats.hoursUnit') : t('stats.minutesUnit')}
          note={
            voice > 0 ? t('stats.busiestAt', { hour: hour(busiest) }) : t('stats.nobodyTalkedYet')
          }
        />
      </div>
      {quiet && <p className="muted stats-quiet">{t('stats.nothingYet')}</p>}
      {/* Nothing written or said yet: the line above says so; empty charts
          on a "1" scale and "No messages yet" would only say it again (ADR
          0146). Who came by which invite still shows. */}
      {!quiet && (
        <>
          <BarChart
            title={t('stats.activeMembersPerDay')}
            summary={t('stats.activeSummary', { count: stats.active_30 })}
            bars={dayBars('active')}
            format={(n) => t('stats.peopleCount', { count: n, value: formatNumber(n) })}
            ticks={dayTicks}
          />
          <BarChart
            title={t('stats.messagesPerDay')}
            summary={t('stats.messagesSummary', { count: messages, value: formatNumber(messages) })}
            bars={dayBars('messages')}
            format={(n) => t('stats.messagesCount', { count: n, value: formatNumber(n) })}
            ticks={dayTicks}
          />
          <BarChart
            title={t('stats.minutesInVoicePerDay')}
            summary={t('stats.minutesSummary', { count: voice, value: formatNumber(voice) })}
            bars={dayBars('voice_minutes')}
            format={(n) => t('stats.minutesCount', { count: n, value: formatNumber(n) })}
            ticks={dayTicks}
          />
          <BarChart
            title={t('stats.busiestHours')}
            summary={t('stats.busiestHoursSummary')}
            bars={stats.hours.map((v, h) => ({ key: String(h), label: hour(h), value: v }))}
            format={(n) => t('stats.minutesCount', { count: n, value: formatNumber(n) })}
            ticks={[0, 6, 12, 18, 23]}
          />
          <section className="stat-list" aria-labelledby="stat-channels">
            <h3 id="stat-channels">{t('stats.liveliestChannels')}</h3>
            {stats.channels.length === 0 ? (
              <p className="muted">{t('stats.noMessagesYet')}</p>
            ) : (
              <ol className="plain-list">
                {stats.channels.map((c) => (
                  <li key={c.id}>
                    <span className="stat-list-name">
                      <Icon name={c.kind === 'voice' ? 'speaker' : 'hash'} />
                      {c.name}
                    </span>
                    <span className="stat-meter" aria-hidden="true">
                      <span
                        style={{ width: `${(c.messages / stats.channels[0].messages) * 100}%` }}
                      />
                    </span>
                    <span className="stat-list-value">
                      {t('stats.messagesCount', {
                        count: c.messages,
                        value: formatNumber(c.messages),
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      <section className="stat-list" aria-labelledby="stat-invites">
        <h3 id="stat-invites">{t('stats.invitesPeopleCameBy')}</h3>
        {stats.invites.length === 0 ? (
          <p className="muted">{t('stats.nobodyJoinedYet')}</p>
        ) : (
          <ol className="plain-list">
            {stats.invites.map((i) => (
              <li key={i.id}>
                <span className="stat-list-name">
                  <Icon name="invite" />
                  {t('stats.inviteBy', {
                    name: i.created_by ?? t('stats.someoneGone'),
                    date: formatDate(i.created_at),
                  })}
                  {!i.active && <span className="muted"> · {t('stats.noLongerWorks')}</span>}
                </span>
                <span className="stat-list-value">
                  {t('stats.joinedCount', { count: i.joined })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function Tile({
  label,
  value,
  unit,
  note,
}: {
  label: string
  value: number
  unit?: string
  note: string
}) {
  return (
    <div className="stat-tile">
      <span className="stat-tile-label">{label}</span>
      <strong className="stat-tile-value">
        {formatNumber(value)}
        {unit && <small> {unit}</small>}
      </strong>
      <span className="stat-tile-note">{note}</span>
    </div>
  )
}
