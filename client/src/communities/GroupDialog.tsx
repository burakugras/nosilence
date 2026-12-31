// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import type { GroupDraft } from '../api/messages'
import { FormMessage } from '../components/Field'
import { useGames } from '../games/games'
import { Dialog } from '../ui/Modal'
import {
  AHEAD_DAYS,
  DEFAULT_SIZE,
  groupProblem,
  localInput,
  MAX_GAME,
  MAX_NOTE,
  MAX_SIZE,
  MIN_SIZE,
} from './groups'

const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i)

/**
 * Making a group post (ADR 0118): the game (the one being played, if shown),
 * how many people with the author, now or a time ahead, and a note.
 */
export function GroupDialog({
  onSend,
  onClose,
}: {
  onSend: (game: string, group: GroupDraft) => Promise<void>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { playing } = useGames()
  const [game, setGame] = useState(playing ?? '')
  const [size, setSize] = useState(DEFAULT_SIZE)
  const [later, setLater] = useState(false)
  // When the dialog opened: the bounds of the time picker.
  const [now] = useState(Date.now)
  // An hour ahead, to the quarter hour, as a start to change.
  const [at, setAt] = useState(() =>
    localInput(Math.ceil((serverNow() + 3_600_000) / 900_000) * 900_000),
  )
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<string>()
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = Date.parse(at)
    // A time the browser cannot read stays as typed, and is refused below.
    const startsAt = !later ? null : Number.isNaN(parsed) ? at : new Date(parsed).toISOString()
    const problem = groupProblem(game, startsAt)
    if (problem) return setMessage(problem)
    setSending(true)
    try {
      await onSend(game.trim(), { kind: 'lfg', size, starts_at: startsAt, note: note.trim() })
      onClose()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t('groups.couldNotSend'))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog title={t('groups.lookForAGroup')} onClose={onClose}>
      <form className="stack-form group-form" onSubmit={(e) => void submit(e)}>
        <label>
          {t('groups.game')}
          <input
            value={game}
            maxLength={MAX_GAME}
            placeholder={t('groups.gamePlaceholder')}
            onChange={(e) => setGame(e.target.value)}
          />
        </label>
        <label>
          {t('groups.groupSize')}
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {t('groups.people', { count: n })}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="group-when-choice">
          <legend>{t('groups.when')}</legend>
          <label className="checkbox">
            <input type="radio" name="when" checked={!later} onChange={() => setLater(false)} />
            {t('groups.now')}
          </label>
          <label className="checkbox">
            <input type="radio" name="when" checked={later} onChange={() => setLater(true)} />
            {t('groups.later')}
          </label>
          {later && (
            <input
              type="datetime-local"
              aria-label={t('groups.startTime')}
              value={at}
              min={localInput(now)}
              max={localInput(now + AHEAD_DAYS * 86_400_000)}
              onChange={(e) => setAt(e.target.value)}
            />
          )}
          <p className="muted">{t('groups.closesHint')}</p>
        </fieldset>
        <label>
          {t('groups.note')}
          <textarea
            value={note}
            rows={2}
            maxLength={MAX_NOTE}
            placeholder={t('groups.notePlaceholder')}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <FormMessage text={message} reserve={false} />
          <button type="button" className="secondary" onClick={onClose}>
            {t('communities.cancel')}
          </button>
          <button type="submit" disabled={sending}>
            {sending ? t('communities.sending') : t('groups.post')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
