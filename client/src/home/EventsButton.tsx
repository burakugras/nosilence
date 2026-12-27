// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * Upcoming events across the user's communities (ADR 0047, ADR 0056): a
 * button in Home's header that opens them. Events starting soon are also in
 * Catch up itself.
 */
import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { UpcomingEvents } from './UpcomingEvents'

export function EventsButton() {
  const { t } = useTranslation()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <button
        type="button"
        className="events-button"
        aria-label={t('home.upcomingEvents')}
        title={t('home.upcomingEvents')}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name="calendar" />
        <span className="label">{t('home.events')}</span>
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          label={t('home.upcomingEvents')}
          onClose={() => setAnchor(null)}
          className="events-popover"
        >
          <UpcomingEvents />
        </Popover>
      )}
    </>
  )
}
