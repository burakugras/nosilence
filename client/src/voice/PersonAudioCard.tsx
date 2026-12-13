// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { VerifyRow } from '../keys/VerifyViews'
import { Avatar } from '../ui/Avatar'
import { DEFAULT_AUDIO, MAX_VOLUME, setPersonAudio, usePeopleAudio } from './peopleAudio'

type Person = { id: string; display_name: string; avatar?: number | null }

/**
 * One person's volume (0-200 %) and "Mute for me" (ADR 0024): what this user
 * hears of them, on this device. Nothing is sent; the person is not told.
 */
export function PersonAudioCard({ person }: { person: Person }) {
  const { t } = useTranslation()
  const people = usePeopleAudio()
  const audio = people[person.id] ?? DEFAULT_AUDIO
  const percent = Math.round(audio.volume * 100)
  return (
    <div className="person-audio">
      <div className="person-audio-head">
        <Avatar id={person.id} name={person.display_name} size="small" avatar={person.avatar} />
        <strong>{person.display_name}</strong>
      </div>
      <label className="person-volume">
        <span className="person-volume-label">
          {t('voice.userVolume')}
          <output>{percent}%</output>
        </span>
        <input
          type="range"
          min={0}
          max={MAX_VOLUME * 100}
          step={5}
          value={percent}
          list="person-volume-marks"
          aria-valuetext={`${percent}%`}
          onChange={(e) => setPersonAudio(person.id, { volume: Number(e.target.value) / 100 })}
        />
        <datalist id="person-volume-marks">
          <option value={100} />
        </datalist>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={audio.muted}
          onChange={(e) => setPersonAudio(person.id, { muted: e.target.checked })}
        />
        {t('voice.muteForMe')}
      </label>
      <div className="person-audio-foot">
        <span>{t('voice.onlyYouHearThisChange')}</span>
        {/* Always there (disabled at 100 %), so the card never changes height. */}
        <button
          type="button"
          className="link-button"
          disabled={audio.volume === DEFAULT_AUDIO.volume}
          onClick={() => setPersonAudio(person.id, { volume: DEFAULT_AUDIO.volume })}
        >
          {t('voice.resetTo100')}
        </button>
      </div>
      <VerifyRow person={{ id: person.id, name: person.display_name }} />
    </div>
  )
}
