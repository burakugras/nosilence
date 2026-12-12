// SPDX-License-Identifier: AGPL-3.0-only
import { Skeleton } from '../ui/Skeleton'
import { useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { getSoundSettings } from '../sounds/sounds'
import {
  addCommunitySound,
  MAX_NAME,
  removeCommunitySound,
  soundBuffer,
  soundProblem,
  useCommunitySounds,
  type CommunitySound,
} from './communitySounds'
import { playBuffer } from './effects'

const failed = (e: unknown, fallback: string) =>
  e instanceof ApiError || e instanceof Error ? e.message : fallback

/** "Victory Horn (final).mp3" becomes "Victory Horn (final)". */
const nameOf = (file: File) => file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, MAX_NAME)

function preview(sound: CommunitySound) {
  void soundBuffer(sound)
    .then((b) => b && playBuffer(b, Math.max(0.3, getSoundSettings().effectsVolume)))
    .catch(() => undefined)
}

/**
 * Owner and moderators: the community's own sound effects (ADR 0052, part 2).
 * A sound is made again as a short WAV and encrypted before it leaves the
 * device.
 */
export function SoundsSection({ communityId }: { communityId: string }) {
  const { list, max, loaded } = useCommunitySounds(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🔊')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage('Choose a sound file.')
    const problem = soundProblem(name, emoji)
    if (problem) return setMessage(problem)
    setMessage(undefined)
    setBusy(true)
    try {
      await addCommunitySound(communityId, file, name, emoji)
      setFile(null)
      setName('')
      setEmoji('🔊')
      if (picker.current) picker.current.value = ''
    } catch (e) {
      setMessage(failed(e, 'Could not add the sound.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">
        {list.length} of {max} sounds. Everyone in this community's calls can play them; the first 5
        seconds are kept, at an even loudness.
      </p>
      {!full && (
        <form className="stack-form" aria-label="New sound" onSubmit={(e) => void add(e)}>
          <label>
            Sound (MP3, WAV, OGG or another audio file)
            <input
              ref={picker}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                if (picked && (!name || (file && name === nameOf(file)))) setName(nameOf(picked))
                setFile(picked)
              }}
            />
          </label>
          <div className="sound-fields">
            <label className="sound-emoji-field">
              Emoji
              <input
                value={emoji}
                maxLength={16}
                onChange={(e) => setEmoji(e.target.value.trim())}
              />
            </label>
            <label>
              Name
              <input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
            </label>
          </div>
          <button type="submit" disabled={busy}>
            {busy ? 'Adding…' : 'Add sound'}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={`A community can have at most ${max} sounds.`} />}
      {!loaded ? (
        <Skeleton kind="lines" rows={3} />
      ) : (
        list.length > 0 && (
          <ul className="plain-list sound-list" aria-label="Community sounds">
            {list.map((s) => (
              <SoundRow key={s.id} communityId={communityId} sound={s} />
            ))}
          </ul>
        )
      )}
    </>
  )
}

function SoundRow({ communityId, sound }: { communityId: string; sound: CommunitySound }) {
  const [message, setMessage] = useState<string>()

  async function remove() {
    if (!window.confirm(`Delete the sound "${sound.name}"?`)) return
    try {
      await removeCommunitySound(communityId, sound)
    } catch (e) {
      setMessage(failed(e, 'Could not delete the sound.'))
    }
  }

  return (
    <li>
      <span className="sound-row-emoji" aria-hidden="true">
        {sound.emoji}
      </span>
      <span className="sound-row-name">{sound.name}</span>
      {sound.file.duration !== undefined && (
        <span className="muted sound-row-length">{sound.file.duration.toFixed(1)} s</span>
      )}
      <span className="row-actions">
        <button
          type="button"
          className="link-button"
          aria-label={`Play ${sound.name}`}
          onClick={() => preview(sound)}
        >
          Play
        </button>
        <button type="button" className="link-button quiet-danger" onClick={() => void remove()}>
          Delete
        </button>
      </span>
      <FormMessage text={message} />
    </li>
  )
}
