// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate, serverNow } from '../data/clock'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { localInput } from '../communities/groups'
import { whenAhead } from '../communities/when'
import { Icon } from '../ui/Icon'
import { choiceTime, reminderChoices } from './times'

/** How far ahead a reminder may be, as the server allows (ADR 0120). */
const AHEAD_DAYS = 365

/**
 * "Remind me" (ADR 0120): the ready times, a time of one's own, and, when
 * the message has a reminder already, when it is and a way to take it off.
 * Scheduling a message (ADR 0121) picks its time here too, with its own words.
 */
export function ReminderChoices({
  at,
  onSet,
  onCancel,
  pickLabel,
  setLabel,
}: {
  /** The reminder already set, if any. */
  at?: string
  onSet: (at: Date) => void
  onCancel?: () => void
  /** The time field's name and its button, when not a reminder's. */
  pickLabel?: string
  setLabel?: string
}) {
  const { t } = useTranslation()
  // When it opened: the ready times and the picker's bounds.
  const [now] = useState(() => serverDate())
  const [picking, setPicking] = useState(false)
  const [value, setValue] = useState(() => localInput(now.getTime() + 3_600_000))
  const [problem, setProblem] = useState<string>()

  function pick(event: FormEvent) {
    event.preventDefault()
    const chosen = new Date(value)
    if (Number.isNaN(chosen.getTime())) return setProblem(t('reminders.pickATime'))
    if (chosen.getTime() <= serverNow()) return setProblem(t('reminders.timeHasPassed'))
    if (chosen.getTime() > now.getTime() + AHEAD_DAYS * 86_400_000)
      return setProblem(t('reminders.atMostAYear'))
    onSet(chosen)
  }

  return (
    <div className="reminder-choices">
      {at && onCancel && (
        <div className="reminder-now">
          <Icon name="clock" />
          <span>{t('reminders.setFor', { when: whenAhead(at) })}</span>
          <button type="button" className="link-button danger-link" onClick={onCancel}>
            {t('reminders.cancel')}
          </button>
        </div>
      )}
      <ul className="reminder-list">
        {reminderChoices(now).map((c) => (
          <li key={c.key}>
            <button type="button" onClick={() => onSet(c.at)}>
              <span>{t(`reminders.choice_${c.key}`)}</span>
              <span className="muted">{choiceTime(c, now)}</span>
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className={picking ? 'open' : undefined}
            aria-expanded={picking}
            onClick={() => setPicking((p) => !p)}
          >
            <span>{t('reminders.pickATimeChoice')}</span>
            <Icon name="chevron" />
          </button>
        </li>
      </ul>
      {picking && (
        <form className="reminder-pick" onSubmit={pick}>
          <input
            type="datetime-local"
            aria-label={pickLabel ?? t('reminders.remindAt')}
            value={value}
            min={localInput(now.getTime())}
            max={localInput(now.getTime() + AHEAD_DAYS * 86_400_000)}
            onChange={(e) => {
              setValue(e.target.value)
              setProblem(undefined)
            }}
          />
          <button type="submit">{setLabel ?? t('reminders.set')}</button>
          {problem && (
            <p className="reminder-problem" role="alert">
              {problem}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
