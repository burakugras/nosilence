// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useId, useRef, useState, type FormEvent } from 'react'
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
  draftFault,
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
  const { t } = useTranslation()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multiple, setMultiple] = useState(false)
  const [duration, setDuration] = useState<number | null>(86_400)
  const [message, setMessage] = useState<string>()
  // The field the message is about, marked and given the focus (ADR 0210).
  const [fault, setFault] = useState<'question' | number>()
  const form = useRef<HTMLFormElement>(null)
  const [sending, setSending] = useState(false)
  const messageId = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problem = draftProblem(question, options)
    if (problem) {
      const at = draftFault(question, options)
      setMessage(problem)
      setFault(at)
      const fields = form.current?.querySelectorAll<HTMLInputElement>('input[maxlength]')
      fields?.[at === 'question' ? 0 : at + 1]?.focus()
      return
    }
    setSending(true)
    try {
      await onSend(question.trim(), {
        options: options.map((o) => o.trim()).filter(Boolean),
        multiple,
        duration,
      })
      onClose()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t('communities.couldNotSendThePoll'))
    } finally {
      setSending(false)
    }
  }

  const marked = (at: 'question' | number) =>
    fault === at ? { 'aria-invalid': true, 'aria-describedby': messageId } : {}
  const mended = () => {
    setFault(undefined)
    setMessage(undefined)
  }

  return (
    <Dialog title={t('communities.createAPoll')} onClose={onClose}>
      <form ref={form} className="stack-form poll-form" onSubmit={(e) => void submit(e)}>
        <label>
          {t('communities.question')}
          <input
            value={question}
            maxLength={MAX_QUESTION}
            placeholder={t('communities.whatShouldWePlayTonight')}
            {...marked('question')}
            onChange={(e) => {
              setQuestion(e.target.value)
              mended()
            }}
          />
        </label>
        <fieldset className="poll-options">
          <legend>{t('communities.options')}</legend>
          {options.map((o, i) => (
            <div key={i} className="poll-option-row">
              <input
                aria-label={t('communities.option', { value: i + 1 })}
                value={o}
                maxLength={MAX_OPTION}
                placeholder={t('communities.option', { value: i + 1 })}
                {...marked(i)}
                onChange={(e) => {
                  setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))
                  mended()
                }}
              />
              {options.length > MIN_OPTIONS && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t('communities.removeOption', { value: i + 1 })}
                  onClick={() => {
                    setOptions((all) => all.filter((_, j) => j !== i))
                    mended()
                  }}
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
              {t('communities.addAnOption')}
            </button>
          )}
        </fieldset>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={multiple}
            onChange={(e) => setMultiple(e.target.checked)}
          />
          {t('communities.allowSeveralAnswers')}
        </label>
        <label>
          {t('communities.runsFor')}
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
          <FormMessage id={messageId} text={message} reserve={false} />
          <button type="button" className="secondary" onClick={onClose}>
            {t('communities.cancel')}
          </button>
          <button type="submit" disabled={sending}>
            {sending ? t('communities.sending') : t('communities.sendPoll')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
