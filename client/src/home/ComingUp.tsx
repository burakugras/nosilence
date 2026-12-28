// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setInterest, type UpcomingEvent } from '../api/events'
import { shownName } from '../communities/channelName'
import { whenText } from '../communities/events/eventTime'
import { Link } from '../components/Link'
import { currentLanguage } from '../i18n'
import { DATE_LOCALES } from '../i18n/languages'
import { Icon } from '../ui/Icon'

/** The rest are under Events in the header. */
const SHOWN = 3

/**
 * The next events beside what is new on Home (ADR 0168): the day as on a
 * calendar's leaf, when and where, and a star for "I'm interested".
 */
export function ComingUp({
  events,
  currentUserId,
  onChanged,
  onError,
}: {
  events: UpcomingEvent[]
  currentUserId: string
  onChanged: () => void
  onError: () => void
}) {
  const { t } = useTranslation()
  if (events.length === 0) return null
  const part = (at: string, options: Intl.DateTimeFormatOptions) =>
    new Date(at).toLocaleDateString(DATE_LOCALES[currentLanguage()], options)
  return (
    <section className="home-block" aria-labelledby="home-coming-up">
      <h3 id="home-coming-up">{t('home.upcomingEvents')}</h3>
      <ul className="home-events">
        {events.slice(0, SHOWN).map((e) => {
          const mine = e.interested.includes(currentUserId)
          const place = e.channel_name ? shownName(e.channel_name) : e.location
          return (
            <li key={e.id}>
              <span className="home-event-day" aria-hidden="true">
                <strong>{part(e.starts_at, { day: 'numeric' })}</strong>
                {part(e.starts_at, { month: 'short' })}
              </span>
              <span className="home-event-words">
                <Link to={`/c/${e.community_id}`}>{e.title}</Link>
                <span>
                  {e.status === 'live' ? t('home.now') : whenText(e.starts_at, null)}
                  {' · '}
                  {e.community_name}
                  {place && ` · ${place}`}
                </span>
              </span>
              <button
                type="button"
                className="icon-button home-event-star"
                aria-label={`${t('communities.iMInterested')}: ${e.title}`}
                title={t('communities.iMInterested')}
                aria-pressed={mine}
                onClick={() => void setInterest(e.id, !mine).then(onChanged, onError)}
              >
                <Icon name="star" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
