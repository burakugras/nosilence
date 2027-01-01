// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { useTranslation } from 'react-i18next'
import { Awaited } from '../ui/Awaited'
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
  reloadCommunitySounds,
  useCommunitySounds,
  type CommunitySound,
} from './communitySounds'
import { playBuffer } from './effects'
import { FilePick } from '../ui/FilePick'
import { confirmAction } from '../ui/confirm'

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
  const { t } = useTranslation()
  const { list, max, loaded, failed: notLoaded } = useCommunitySounds(communityId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🔊')
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const full = list.length >= max

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return setMessage(t('soundboard.chooseASoundFile'))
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
      setMessage(failed(e, t('soundboard.couldNotAddTheSound')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted">
        {t('soundboard.ofSoundsEveryoneInThis', { length: list.length, max })}
      </p>
      {!full && (
        <form
          className="stack-form"
          aria-label={t('soundboard.newSound')}
          onSubmit={(e) => void add(e)}
        >
          <FilePick
            label={t('soundboard.soundMp3WavOggOr')}
            accept="audio/*"
            file={file}
            inputRef={picker}
            preview="sound"
            onPick={(picked) => {
              // The name follows the file until the user writes one.
              if (picked && (!name || (file && name === nameOf(file)))) setName(nameOf(picked))
              setFile(picked)
            }}
          />
          <div className="sound-fields">
            <label className="sound-emoji-field">
              {t('soundboard.emoji')}
              <input
                value={emoji}
                maxLength={16}
                onChange={(e) => setEmoji(e.target.value.trim())}
              />
            </label>
            <label>
              {t('soundboard.name')}
              <input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
            </label>
          </div>
          <button type="submit" disabled={busy}>
            {busy ? t('soundboard.adding') : t('soundboard.addSound')}
          </button>
          <FormMessage text={message} />
        </form>
      )}
      {full && <FormMessage text={t('soundboard.aCommunityCanHaveAt', { max })} />}
      {!loaded ? (
        <Awaited
          failed={!!notLoaded}
          again={() => void reloadCommunitySounds(communityId)}
          kind="lines"
          rows={3}
          className="compact"
        />
      ) : list.length === 0 ? (
        // An empty list says where added ones go (ADR 0095).
        <EmptyState className="compact">
          <p>{t('soundboard.soundsShowHere')}</p>
        </EmptyState>
      ) : (
        <ul className="plain-list sound-list" aria-label={t('soundboard.communitySounds')}>
          {list.map((s) => (
            <SoundRow key={s.id} communityId={communityId} sound={s} />
          ))}
        </ul>
      )}
    </>
  )
}

function SoundRow({ communityId, sound }: { communityId: string; sound: CommunitySound }) {
  const { t } = useTranslation()
  const [message, setMessage] = useState<string>()

  async function remove() {
    const text = t('soundboard.deleteTheSound', { name: sound.name })
    if (!(await confirmAction(text, t('ui.deleteIt')))) return
    try {
      await removeCommunitySound(communityId, sound)
    } catch (e) {
      setMessage(failed(e, t('soundboard.couldNotDeleteTheSound')))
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
          aria-label={t('soundboard.play', { name: sound.name })}
          onClick={() => preview(sound)}
        >
          {t('soundboard.play2')}
        </button>
        <button type="button" className="link-button quiet-danger" onClick={() => void remove()}>
          {t('soundboard.delete')}
        </button>
      </span>
      <FormMessage text={message} />
    </li>
  )
}
