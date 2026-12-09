// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Automatic moderation in the community's settings (ADR 0053): slow mode for
 * each channel, and the word filter. Moderators and the owner.
 */
import { useState, type FormEvent } from 'react'
import { putWordFilter, setSlowMode, type Channel } from '../api/communities'
import { ApiError } from '../api/http'
import { useCommunity } from '../communities/communityContext'
import { FormMessage } from '../components/Field'
import { refreshKeyring } from '../keys/groupKeys'
import { Icon } from '../ui/Icon'
import { PACES, paceLabel } from './slowMode'
import { MAX_WORDS, parseWords } from './match'
import { noteWordFilter, sealWords, useWordFilter } from './wordFilter'

export function AutoModerationSection() {
  return (
    <>
      <SlowModeSetting />
      <WordFilterSetting />
    </>
  )
}

function SlowModeSetting() {
  const { channels } = useCommunity()
  return (
    <section className="automod-part" aria-labelledby="slow-mode-title">
      <h3 id="slow-mode-title">Slow mode</h3>
      <p className="muted">
        Members wait between their messages in a channel, and in each of its threads. Moderators and
        the owner do not.
      </p>
      <ul className="plain-list slow-mode-list" aria-label="Slow mode">
        {channels.map((c) => (
          <SlowModeRow key={c.id} channel={c} />
        ))}
      </ul>
    </section>
  )
}

function SlowModeRow({ channel }: { channel: Channel }) {
  // The choice shows at once; the channel list catches up.
  const [pending, setPending] = useState<number>()
  const [error, setError] = useState<string>()
  const current = channel.slow_mode ?? 0
  const [seen, setSeen] = useState(current)
  if (seen !== current) {
    setSeen(current)
    setPending(undefined)
  }
  const value = pending ?? current

  async function change(seconds: number) {
    setPending(seconds)
    setError(undefined)
    try {
      await setSlowMode(channel.id, seconds)
    } catch (e) {
      setPending(undefined)
      setError(e instanceof ApiError ? e.message : 'Could not change it.')
    }
  }

  const id = `slow-mode-${channel.id}`
  return (
    <li className="slow-mode-row">
      <label htmlFor={id} className="slow-mode-channel">
        <Icon name={channel.kind === 'text' ? 'hash' : 'speaker'} />
        <span>{channel.name}</span>
      </label>
      <select id={id} value={value} onChange={(e) => void change(Number(e.target.value))}>
        {PACES.map((p) => (
          <option key={p} value={p}>
            {p === 0 ? 'Off' : paceLabel(p)}
          </option>
        ))}
      </select>
      {error && (
        <p className="form-message" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

function WordFilterSetting() {
  const { community } = useCommunity()
  const filter = useWordFilter(community.id)
  const saved = filter.words ?? []
  const [draft, setDraft] = useState<string>()
  const [notice, setNotice] = useState<{ text: string; kind: 'error' | 'info' }>()
  const [saving, setSaving] = useState(false)
  // Sealed, but this device cannot open it (yet): keep it rather than
  // overwrite a list nobody here can see.
  const unreadable = !!filter.sealed && filter.words === null
  const text = draft ?? saved.join('\n')
  const words = parseWords(text)
  const unchanged = words.join('\n') === saved.join('\n')

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setNotice(undefined)
    const place = { kind: 'community' as const, id: community.id }
    const put = async () =>
      putWordFilter(community.id, words.length ? await sealWords(community.id, words) : null)
    try {
      let stored
      try {
        stored = await put()
      } catch (e) {
        // The community's key changed meanwhile: seal again with the new one.
        if (!(e instanceof ApiError && e.status === 409)) throw e
        await refreshKeyring(place)
        stored = await put()
      }
      noteWordFilter(community.id, stored)
      setDraft(undefined)
      setNotice({
        text: words.length
          ? `Saved. ${words.length === 1 ? '1 entry' : `${words.length} entries`} in the filter.`
          : 'The word filter is off.',
        kind: 'info',
      })
    } catch (e) {
      setNotice({
        text: e instanceof ApiError ? e.message : 'Could not save the word filter.',
        kind: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="automod-part" aria-labelledby="word-filter-title">
      <h3 id="word-filter-title">Word filter</h3>
      <p className="muted">
        A message with one of these is not sent; the writer is told which word to change. If one
        gets through anyway, members&rsquo; apps hide it and report it to you. The list is sealed
        with the community&rsquo;s key: the server cannot read it, but every member&rsquo;s app can.
      </p>
      {unreadable ? (
        <p className="muted">
          <Icon name="lock" /> This device cannot open the list yet: it waits for the
          community&rsquo;s key.
        </p>
      ) : (
        <form onSubmit={(e) => void save(e)}>
          <label htmlFor="word-filter-words">Words and phrases</label>
          <textarea
            id="word-filter-words"
            className="word-filter-words"
            rows={7}
            value={text}
            spellCheck={false}
            aria-describedby="word-filter-hint"
            onChange={(e) => setDraft(e.target.value)}
          />
          <p id="word-filter-hint" className="muted">
            One per line, up to {MAX_WORDS}. Case and accents do not matter. A * at the start or end
            also matches part of a word: <code>spam*</code> catches &ldquo;spammer&rdquo;.
          </p>
          <div className="form-actions">
            <button type="submit" disabled={saving || unchanged}>
              {words.length === 0 && saved.length > 0 ? 'Turn the filter off' : 'Save'}
            </button>
          </div>
        </form>
      )}
      <FormMessage text={notice?.text} kind={notice?.kind} />
    </section>
  )
}
