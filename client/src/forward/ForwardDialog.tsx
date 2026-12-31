// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { toast } from '../ui/toasts'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import type { Forwarded, Message } from '../api/messages'
import { plainText } from '../communities/format'
import { FormMessage } from '../components/Field'
import { fold } from '../search/terms'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { Dialog } from '../ui/Modal'
import { Skeleton } from '../ui/Skeleton'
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
  const { t } = useTranslation()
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
          why: err instanceof ApiError ? err.message : t('forward.couldNotSendIt'),
        })
      }
    }
    setBusy(false)
    const sent = picked.length - failed.length
    if (sent > 0) toast(t('forward.forwardedTo', { count: sent }))
    if (failed.length === 0) return onClose()
    // What went stays sent; the rest stays picked to try again.
    setPicked(failed.map((f) => f.target.key))
    setError(failed.map((f) => `${f.target.name}: ${f.why}`).join(' '))
  }

  return (
    <Dialog title={t('forward.forwardMessage')} onClose={onClose}>
      <form className="stack-form forward-form" onSubmit={(e) => void submit(e)}>
        <blockquote className="forward-preview">
          {preview || (files > 0 ? '' : t('forward.emptyMessage'))}
          {files > 0 && (
            <span className="muted">
              {preview ? ' · ' : ''}
              {t('forward.files', { count: files })}
            </span>
          )}
        </blockquote>
        <input
          type="search"
          aria-label={t('forward.searchChannelsAndConversations')}
          placeholder={t('forward.searchChannelsAndConversations')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="muted forward-count" role="status">
          {picked.length === 0
            ? t('forward.pickUpToPlaces', { MAXTARGETS: MAX_TARGETS })
            : t('forward.ofPicked', { length: picked.length, MAXTARGETS: MAX_TARGETS })}
        </p>
        <ul
          className="forward-targets"
          aria-label={t('forward.placesToForwardTo')}
          aria-busy={!targets}
        >
          {!targets && (
            <li>
              <Skeleton kind="people" />
            </li>
          )}
          {targets === 'failed' && <li className="muted">{t('forward.couldNotLoadYourPlaces')}</li>}
          {Array.isArray(targets) && shown.length === 0 && (
            <li className="muted">{t('forward.nothingMatches')}</li>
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
                  {/* Two people can have one name (ADR 0197). */}
                  {t.picture &&
                    (t.kind === 'channel' ? (
                      <CommunityMark
                        id={t.picture.id}
                        color={t.picture.color}
                        picture={t.picture.version}
                        size="small"
                      />
                    ) : (
                      <Avatar
                        id={t.picture.id}
                        name={t.name}
                        avatar={t.picture.version}
                        size="small"
                      />
                    ))}
                  <span className="forward-target-name">{t.name}</span>
                  <span className="muted forward-target-group">{t.group}</span>
                </label>
              </li>
            )
          })}
        </ul>
        <label>
          {t('forward.addAMessageOptional')}
          <textarea
            rows={2}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <FormMessage text={error} reserve={false} />
          <button type="button" className="secondary" onClick={onClose}>
            {t('forward.cancel')}
          </button>
          <button type="submit" disabled={busy || picked.length === 0}>
            {busy ? t('forward.forwarding') : t('forward.forward')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
