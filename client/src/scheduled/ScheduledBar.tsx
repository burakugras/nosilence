// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import { whenAhead } from '../communities/when'
import { ReminderChoices } from '../reminders/ReminderChoices'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { toast } from '../ui/toasts'
import {
  cancelScheduled,
  editScheduled,
  moveScheduled,
  sendScheduled,
  type Scheduled,
  type ScheduledExtras,
} from './scheduledStore'

/** A text ready to seal (custom emoji in their wire form) and what goes with it, or why not. */
export type Prepared = { text: string; extras: ScheduledExtras } | { problem: string }

/**
 * Above the composer (ADR 0121): how many messages wait to go here, and, open,
 * each with its time, to edit, move, send now or delete.
 */
export function ScheduledBar({
  items,
  prepare,
  typed,
}: {
  items: Scheduled[]
  /** Checks and readies an edited text, as the composer does a new one. */
  prepare: (text: string) => Prepared
  /** A sealed text as the composer shows it (custom emoji as :name:). */
  typed: (text: string) => string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [moving, setMoving] = useState<{ item: Scheduled; anchor: HTMLElement } | null>(null)
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  if (items.length === 0) return null

  async function act(item: Scheduled, run: () => Promise<void>, done?: string) {
    setBusy(item.id)
    setProblem(null)
    try {
      await run()
      if (done) toast(done)
    } catch (e) {
      setProblem({
        id: item.id,
        text: e instanceof ApiError ? e.message : t('scheduled.couldNotChange'),
      })
    } finally {
      setBusy(null)
    }
  }

  function save(event: FormEvent, item: Scheduled) {
    event.preventDefault()
    if (!editing) return
    const ready = prepare(editing.text)
    if ('problem' in ready) return setProblem({ id: item.id, text: ready.problem })
    void act(item, async () => {
      await editScheduled(item, ready.text, ready.extras)
      setEditing(null)
    })
  }

  const failed = items.some((i) => i.held === 'failed')

  return (
    <div className={open ? 'scheduled-bar open' : 'scheduled-bar'}>
      <button
        type="button"
        className={failed ? 'scheduled-toggle failed' : 'scheduled-toggle'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="clock" />
        <span>{t('scheduled.count', { count: items.length })}</span>
        <Icon name="chevron" />
      </button>
      {open && (
        <ul className="scheduled-list" aria-label={t('scheduled.list')}>
          {items.map((item) => {
            const isEditing = editing?.id === item.id
            return (
              <li key={item.id} className={item.held ? `held ${item.held}` : undefined}>
                <p className="scheduled-when">
                  <Icon name="clock" />
                  {t('scheduled.sends', { when: whenAhead(item.send_at) })}
                </p>
                {isEditing ? (
                  <form className="scheduled-edit" onSubmit={(e) => save(e, item)}>
                    <textarea
                      aria-label={t('scheduled.editLabel')}
                      value={editing.text}
                      rows={2}
                      autoFocus
                      onChange={(e) => setEditing({ id: item.id, text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditing(null)
                        if (e.key === 'Enter' && !e.shiftKey) save(e, item)
                      }}
                    />
                    <div className="scheduled-edit-actions">
                      <button type="button" className="secondary" onClick={() => setEditing(null)}>
                        {t('scheduled.cancelEdit')}
                      </button>
                      <button type="submit" disabled={busy === item.id}>
                        {t('scheduled.save')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className={item.text === null ? 'scheduled-text muted' : 'scheduled-text'}>
                    {item.text === null ? t('scheduled.cannotOpen') : typed(item.text)}
                  </p>
                )}
                {item.held && (
                  <p className="scheduled-held" role="note">
                    {item.held === 'key'
                      ? t('scheduled.waitingKey')
                      : t(`scheduled.problem_${item.problem ?? 'failed'}`)}
                  </p>
                )}
                {problem?.id === item.id && (
                  <p className="scheduled-problem" role="alert">
                    {problem.text}
                  </p>
                )}
                {!isEditing && (
                  <div className="scheduled-actions">
                    {item.text !== null && (
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy === item.id}
                        onClick={() => setEditing({ id: item.id, text: typed(item.text ?? '') })}
                      >
                        {t('scheduled.edit')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="link-button"
                      disabled={busy === item.id}
                      onClick={(e) => setMoving({ item, anchor: e.currentTarget })}
                    >
                      {t('scheduled.changeTime')}
                    </button>
                    {item.held !== 'key' && (
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy === item.id}
                        onClick={() =>
                          void act(item, () => sendScheduled(item), t('scheduled.sent'))
                        }
                      >
                        {t('scheduled.sendNow')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="link-button danger-link"
                      disabled={busy === item.id}
                      onClick={() =>
                        void act(item, () => cancelScheduled(item), t('scheduled.removed'))
                      }
                    >
                      {t('scheduled.remove')}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {moving && (
        <Popover
          anchor={moving.anchor}
          side="above"
          label={t('scheduled.changeTime')}
          className="reminder-popover"
          onClose={() => setMoving(null)}
        >
          <ReminderChoices
            pickLabel={t('scheduled.sendAt')}
            setLabel={t('scheduled.schedule')}
            onSet={(when) => {
              const { item } = moving
              setMoving(null)
              void act(
                item,
                () => moveScheduled(item, when),
                t('scheduled.scheduledFor', {
                  when: whenAhead(when.toISOString()),
                }),
              )
            }}
          />
        </Popover>
      )}
    </div>
  )
}
