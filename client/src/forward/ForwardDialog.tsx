// SPDX-License-Identifier: AGPL-3.0-only
import { toast } from '../ui/toasts'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import type { Forwarded, Message } from '../api/messages'
import { plainText } from '../communities/format'
import { FormMessage } from '../components/Field'
import { fold } from '../search/terms'
import { Dialog } from '../ui/Modal'
import { MAX_TARGETS, type ForwardTarget } from './origin'

type Load = (currentUserId: string) => Promise<ForwardTarget[]>
type Send = (target: ForwardTarget, m: Message, origin: Forwarded, note: string) => Promise<void>

// Loaded when a message is forwarded, not with every message list.
const loadTargets: Load = async (id) => (await import('./forward')).loadTargets(id)
const forwardTo: Send = async (...args) => (await import('./forward')).forwardTo(...args)

const MAX_NOTE = 500

/**
 * Forwards a message (ADR 0043) to up to five channels and conversations,
 * with an optional note sent after it.
 */
export function ForwardDialog({
  message,
  origin,
  currentUserId,
  onClose,
  load = loadTargets,
  send = forwardTo,
}: {
  message: Message
  origin: Forwarded
  currentUserId: string
  onClose: () => void
  load?: Load
  send?: Send
}) {
  const [targets, setTargets] = useState<ForwardTarget[] | 'failed'>()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let live = true
    load(currentUserId)
      .then((t) => live && setTargets(t))
      .catch(() => live && setTargets('failed'))
    return () => {
      live = false
    }
  }, [load, currentUserId])

  const shown = useMemo(() => {
    if (!Array.isArray(targets)) return []
    const q = fold(query.trim())
    return q ? targets.filter((t) => fold(`${t.name} ${t.group}`).includes(q)) : targets
  }, [targets, query])

  const full = picked.length >= MAX_TARGETS
  const files = message.attachments?.length ?? 0
  const preview = plainText(message.text)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!Array.isArray(targets) || picked.length === 0) return
    setBusy(true)
    setError(undefined)
    const failed: { target: ForwardTarget; why: string }[] = []
    for (const key of picked) {
      const target = targets.find((t) => t.key === key)
      if (!target) continue
      try {
        await send(target, message, origin, note)
      } catch (err) {
        failed.push({
          target,
          why: err instanceof ApiError ? err.message : 'Could not send it.',
        })
      }
    }
    setBusy(false)
    const sent = picked.length - failed.length
    if (sent > 0) toast(sent === 1 ? 'Forwarded' : `Forwarded to ${sent} places`)
    if (failed.length === 0) return onClose()
    // What went stays sent; the rest stays picked to try again.
    setPicked(failed.map((f) => f.target.key))
    setError(failed.map((f) => `${f.target.name}: ${f.why}`).join(' '))
  }

  return (
    <Dialog title="Forward message" onClose={onClose}>
      <form className="stack-form forward-form" onSubmit={(e) => void submit(e)}>
        <blockquote className="forward-preview">
          {preview || (files > 0 ? '' : 'Empty message')}
          {files > 0 && (
            <span className="muted">
              {preview ? ' · ' : ''}
              {files === 1 ? '1 file' : `${files} files`}
            </span>
          )}
        </blockquote>
        <input
          type="search"
          aria-label="Search channels and conversations"
          placeholder="Search channels and conversations"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="muted forward-count" role="status">
          {picked.length === 0
            ? `Pick up to ${MAX_TARGETS} places.`
            : `${picked.length} of ${MAX_TARGETS} picked.`}
        </p>
        <ul className="forward-targets" aria-label="Places to forward to" aria-busy={!targets}>
          {targets === 'failed' && <li className="muted">Could not load your places.</li>}
          {Array.isArray(targets) && shown.length === 0 && (
            <li className="muted">Nothing matches.</li>
          )}
          {shown.map((t) => {
            const on = picked.includes(t.key)
            return (
              <li key={t.key}>
                <label className={on ? 'forward-target on' : 'forward-target'}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() =>
                      setPicked((p) => (on ? p.filter((k) => k !== t.key) : [...p, t.key]))
                    }
                  />
                  <span className="forward-target-name">{t.name}</span>
                  <span className="muted forward-target-group">{t.group}</span>
                </label>
              </li>
            )
          })}
        </ul>
        <label>
          Add a message (optional)
          <textarea
            rows={2}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <FormMessage text={error} />
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy || picked.length === 0}>
            {busy ? 'Forwarding…' : 'Forward'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
