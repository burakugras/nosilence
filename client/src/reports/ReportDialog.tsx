// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import { reportMember, reportMessage, type ReportCategory } from '../api/reports'
import { FormMessage } from '../components/Field'
import { Dialog } from '../ui/Modal'
import { CATEGORIES } from './categories'

const MAX_NOTE = 300

export type ReportSubject =
  | { kind: 'message'; messageId: string; author: string }
  | { kind: 'member'; userId: string; name: string }

/**
 * Reporting a message or a member to the community's moderators (ADR 0053):
 * a category and an optional note. Only the moderators and the owner see who
 * reported; the reported person is not told.
 */
export function ReportDialog({
  communityId,
  communityName,
  subject,
  onClose,
  send = { message: reportMessage, member: reportMember },
}: {
  communityId: string
  communityName: string
  subject: ReportSubject
  onClose: () => void
  send?: { message: typeof reportMessage; member: typeof reportMember }
}) {
  const [category, setCategory] = useState<ReportCategory>()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const about = subject.kind === 'message' ? `a message by ${subject.author}` : `${subject.name}`

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!category) {
      setError('Choose what is wrong.')
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      const why = note.trim() || undefined
      if (subject.kind === 'message')
        await send.message(communityId, subject.messageId, category, why)
      else await send.member(communityId, subject.userId, category, why)
      setSent(true)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the report. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={subject.kind === 'message' ? 'Report message' : 'Report member'}
      onClose={onClose}
    >
      {sent ? (
        <div className="report-sent" role="status">
          <p>
            <strong>Thanks for telling us.</strong>
          </p>
          <p className="muted">
            The moderators of {communityName} will look at it. You get a notification when they
            have.
          </p>
          <div className="dialog-actions">
            <button type="button" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form className="stack-form report-form" onSubmit={(e) => void submit(e)}>
          <p className="muted">
            Report {about} to the moderators of {communityName}. They see who reported it;{' '}
            {subject.kind === 'message' ? 'its author' : 'they'} will not be told.
          </p>
          <div
            className="level-cards report-categories"
            role="radiogroup"
            aria-label="What is wrong"
          >
            {CATEGORIES.map((c) => (
              <label
                key={c.value}
                className={category === c.value ? 'level-card on' : 'level-card'}
              >
                <input
                  type="radio"
                  name="category"
                  value={c.value}
                  checked={category === c.value}
                  onChange={() => setCategory(c.value)}
                />
                <span className="level-text">
                  <span className="level-label">{c.label}</span>
                  <span className="level-hint">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <label>
            Note for the moderators (optional)
            <textarea
              rows={3}
              maxLength={MAX_NOTE}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <FormMessage reserve={false} text={error} />
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send report'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
