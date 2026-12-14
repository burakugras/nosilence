// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { useCallback, useEffect, useState } from 'react'
import { listUpcomingEvents, type UpcomingEvent } from '../api/events'
import { repeatText, whenText } from '../communities/events/eventTime'
import { useUserEvents } from '../gateway/userLive'
import { Link } from '../components/Link'
import { Icon } from '../ui/Icon'
import { shownName } from '../communities/channelName'
import { useKeptState } from '../data/useKeptState'

/** Checked again this often, so "Now" and the times stay right. */
const REFRESH_MS = 60_000

/**
 * "Upcoming events" on the home page (ADR 0047): across the user's
 * communities, what is on now and what starts this week, and later events
 * they are interested in. A card opens its community.
 */
export function UpcomingEvents({
  load = listUpcomingEvents,
}: {
  load?: typeof listUpcomingEvents
}) {
  const { t } = useTranslation()
  const [events, setEvents] = useKeptState<UpcomingEvent[]>('upcoming-events')
  const [failed, setFailed] = useState(false)

  const reload = useCallback(() => {
    load()
      .then((e) => {
        setEvents(e)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [load, setEvents])

  useEffect(() => {
    reload()
    const timer = window.setInterval(reload, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])
  useUserEvents((event) => {
    if (event === 'event_started' || event === 'events_changed' || event === 'joined') reload()
  })

  return (
    <section className="home-card" aria-labelledby="upcoming-events">
      <h2 id="upcoming-events">{t('home.upcomingEvents')}</h2>
      {events === undefined ? (
        failed ? (
          <p className="home-empty">{t('home.couldNotLoadTheEvents')}</p>
        ) : (
          <Skeleton kind="lines" rows={2} />
        )
      ) : events.length === 0 ? (
        <EmptyState className="small">
          <p className="home-empty">{t('home.nothingPlannedThisWeekIn')}</p>
        </EmptyState>
      ) : (
        <ul className="upcoming-list" aria-label={t('home.upcomingEvents')}>
          {events.map((e) => {
            const live = e.status === 'live'
            const place = e.channel_name ? shownName(e.channel_name) : e.location
            return (
              <li key={e.id}>
                <Link to={`/c/${e.community_id}`} className={live ? 'upcoming live' : 'upcoming'}>
                  <span className="upcoming-when">
                    {live ? (
                      <>
                        <span className="event-dot" aria-hidden="true" />
                        {t('home.now')}
                      </>
                    ) : (
                      whenText(e.starts_at, null)
                    )}
                    {e.repeat && (
                      <span className="upcoming-repeat" title={repeatText(e)}>
                        <Icon name="repeat" />
                        <span className="visually-hidden">{repeatText(e)}</span>
                      </span>
                    )}
                  </span>
                  <strong className="upcoming-title">{e.title}</strong>
                  <span className="upcoming-where">
                    {e.community_name}
                    {place && (
                      <>
                        {' · '}
                        <Icon name={e.channel_name ? 'speaker' : 'place'} />
                        {place}
                      </>
                    )}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
