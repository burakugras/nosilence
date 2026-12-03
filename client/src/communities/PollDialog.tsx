// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import type { PollDraft } from '../api/messages'
import { FormMessage } from '../components/Field'
import { Icon } from '../ui/Icon'
import { Dialog } from '../ui/Modal'
import {
  draftProblem,
  MAX_OPTION,
  MAX_OPTIONS,
  MAX_QUESTION,
  MIN_OPTIONS,
  POLL_DURATIONS,
} from './polls'

/**
 * Making a poll (ADR 0039): a question, 2-10 options, one or several choices,
 * and how long it runs. `onSend` sends it as a message; the words are sealed.
 */
export function PollDialog({
  onSend,
  onClose,
}: {
  onSend: (question: string, poll: PollDraft) => Promise<void>
  onClose: () => void
}) {
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multiple, setMultiple] = useState(false)
  const [duration, setDuration] = useState<number | null>(86_400)
  const [message, setMessage] = useState<string>()
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problem = draftProblem(question, options)
    if (problem) return setMessage(problem)
    setSending(true)
    try {
      await onSend(question.trim(), {
        options: options.map((o) => o.trim()).filter(Boolean),
        multiple,
        duration,
      })
      onClose()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not send the poll.')
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog title="Create a poll" onClose={onClose}>
      <form className="stack-form poll-form" onSubmit={(e) => void submit(e)}>
        <label>
          Question
          <input
            value={question}
            maxLength={MAX_QUESTION}
            placeholder="What should we play tonight?"
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <fieldset className="poll-options">
          <legend>Options</legend>
          {options.map((o, i) => (
            <div key={i} className="poll-option-row">
              <input
                aria-label={`Option ${i + 1}`}
                value={o}
                maxLength={MAX_OPTION}
                placeholder={`Option ${i + 1}`}
                onChange={(e) =>
                  setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))
                }
              />
              {options.length > MIN_OPTIONS && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => setOptions((all) => all.filter((_, j) => j !== i))}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          ))}
          {options.length < MAX_OPTIONS && (
            <button
              type="button"
              className="link-button"
              onClick={() => setOptions((all) => [...all, ''])}
            >
              Add an option
            </button>
          )}
        </fieldset>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={multiple}
            onChange={(e) => setMultiple(e.target.checked)}
          />
          Allow several answers
        </label>
        <label>
          Runs for
          <select
            value={duration ?? ''}
            onChange={(e) => setDuration(e.target.value ? Number(e.target.value) : null)}
          >
            {POLL_DURATIONS.map((d) => (
              <option key={d.label} value={d.seconds ?? ''}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={sending}>
            {sending ? 'Sending…' : 'Send poll'}
          </button>
        </div>
        <FormMessage text={message} reserve={false} />
      </form>
    </Dialog>
  )
}
