// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import type { Level, LevelTarget } from '../api/notificationSettings'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Icon, type IconName } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { PinButton } from '../sidebarPins/PinButton'
import { saveLevel, settingOf, useLevels } from './levels'
import { formatDateTime } from '../ui/dates'

type Duration = 'forever' | '1h' | '8h' | '24h'

/** The levels, in the user's language (ADR 0084). */
const levels = (): { value: Level; label: string; hint: string; icon: IconName }[] => [
  {
    value: 'all',
    label: t('notifications.allMessages'),
    hint: t('notifications.everyNewMessage'),
    icon: 'megaphone',
  },
  {
    value: 'mentions',
    label: t('notifications.onlyMentions'),
    hint: t('notifications.mentionsHint'),
    icon: 'at',
  },
  {
    value: 'none',
    label: t('notifications.nothing'),
    hint: t('notifications.noNotificationsAtAll'),
    icon: 'megaphoneOff',
  },
]

const DURATIONS: Duration[] = ['1h', '8h', '24h', 'forever']

const untilOf = (d: Duration) =>
  d === 'forever'
    ? null
    : new Date(serverNow() + { '1h': 1, '8h': 8, '24h': 24 }[d] * 3_600_000).toISOString()

/**
 * How a community, a channel or a conversation notifies (ADR 0018, 0019): the
 * level as cards, how long as a row of choices. A channel can also follow its
 * community ("Default").
 */
export function NotificationMenu({
  type,
  id,
  name,
  defaultLabel,
  anchor,
  side,
  onClose,
}: {
  type: LevelTarget
  id: string
  name: string
  /** For a channel: what "Default" means (the community's level). */
  defaultLabel?: string
  anchor: HTMLElement
  side?: 'below' | 'left'
  onClose: () => void
}) {
  const { t } = useTranslation()
  useLevels()
  const current = settingOf(type, id)
  const [level, setLevel] = useState<Level | 'default'>(
    current?.level ?? (defaultLabel ? 'default' : 'all'),
  )
  const [duration, setDuration] = useState<Duration>('forever')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      // "All messages" with no end is the default for communities and conversations.
      const plainDefault = !defaultLabel && level === 'all' && duration === 'forever'
      await saveLevel(
        type,
        id,
        plainDefault ? 'default' : level,
        level === 'default' ? null : untilOf(duration),
      )
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('notifications.couldNotSave'))
    } finally {
      setBusy(false)
    }
  }

  const options: { value: Level | 'default'; label: string; hint: string; icon: IconName }[] =
    defaultLabel
      ? [
          {
            value: 'default',
            label: t('notifications.default'),
            hint: t('notifications.asTheCommunity', { defaultLabel }),
            icon: 'people',
          },
          ...levels(),
        ]
      : levels()

  return (
    <Popover
      anchor={anchor}
      side={side}
      label={t('notifications.notificationsFor', { name })}
      className="notification-menu"
      onClose={onClose}
    >
      <form onSubmit={(e) => void onSubmit(e)}>
        <header className="popover-header">
          <span className="popover-title">{t('notifications.notifications')}</span>
          <span className="popover-subtitle">{name}</span>
        </header>
        {type !== 'community' && <PinButton type={type} id={id} onDone={onClose} />}
        <div
          className="level-cards"
          role="radiogroup"
          aria-label={t('notifications.notifyMeAbout')}
        >
          {options.map((o) => (
            <label key={o.value} className={level === o.value ? 'level-card on' : 'level-card'}>
              <input
                type="radio"
                name="level"
                value={o.value}
                checked={level === o.value}
                onChange={() => setLevel(o.value)}
              />
              <Icon name={o.icon} />
              <span className="level-text">
                <span className="level-label">{o.label}</span>
                <span className="level-hint">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {level !== 'default' && (
          <div className="duration" role="radiogroup" aria-label={t('notifications.forHowLong')}>
            <span className="duration-title">{t('notifications.forHowLong')}</span>
            <div className="segmented">
              {DURATIONS.map((d) => (
                <label key={d} className={duration === d ? 'on' : undefined}>
                  <input
                    type="radio"
                    name="duration"
                    value={d}
                    checked={duration === d}
                    onChange={() => setDuration(d)}
                  />
                  {t(`notifications.duration_${d}`)}
                </label>
              ))}
            </div>
          </div>
        )}
        {current?.until && (
          <p className="muted until-note">
            {t('notifications.nowSetUntil', { value: formatDateTime(current.until) })}
          </p>
        )}
        <FormMessage reserve={false} text={error} />
        <div className="popover-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {t('notifications.cancel')}
          </button>
          <button type="submit" disabled={busy}>
            {t('notifications.save')}
          </button>
        </div>
      </form>
    </Popover>
  )
}
