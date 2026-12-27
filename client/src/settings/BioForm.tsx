// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import type { User } from '../api/accounts'
import { ApiError } from '../api/http'
import { saveBio } from '../api/profile'
import { FormMessage } from '../components/Field'
import { useMyProfile } from '../presence/myProfile'

const MAX_BIO = 190
const MAX_LINES = 6

/** A few words on the user's card (ADR 0160). */
export function BioForm({ onSaved }: { onSaved: (user: User) => void }) {
  const { t } = useTranslation()
  const { bio } = useMyProfile()
  const [text, setText] = useState(bio ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  // As the server counts them: characters, not UTF-16 units.
  const left = MAX_BIO - [...text.trim()].length
  const wrong =
    left < 0
      ? t('settings.profile.aboutMeTooLong', { max: MAX_BIO })
      : text.trim().split('\n').length > MAX_LINES
        ? t('settings.profile.aboutMeTooManyLines', { max: MAX_LINES })
        : undefined

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (wrong) return
    setBusy(true)
    setError(undefined)
    setSaved(false)
    try {
      const user = await saveBio(text)
      onSaved(user)
      setText(user.bio ?? '')
      setSaved(true)
    } catch (e) {
      setError(
        e instanceof ApiError
          ? (e.field('bio') ?? e.message)
          : t('settings.profile.couldNotSaveAboutMe'),
      )
    } finally {
      setBusy(false)
    }
  }

  const problem = wrong ?? error
  return (
    <form className="stack-form bio-form" onSubmit={(e) => void submit(e)} noValidate>
      <h3 id="bio-heading">{t('settings.profile.aboutMe')}</h3>
      <textarea
        rows={3}
        value={text}
        aria-labelledby="bio-heading"
        aria-describedby="bio-hint bio-left"
        aria-invalid={wrong ? true : undefined}
        placeholder={t('settings.profile.aboutMePlaceholder')}
        onChange={(e) => {
          setText(e.target.value)
          setSaved(false)
          setError(undefined)
        }}
      />
      <p className="bio-notes">
        <span id="bio-hint">{t('settings.profile.aboutMeSeenBy')}</span>
        <span id="bio-left">{t('settings.profile.charactersLeft', { count: left })}</span>
      </p>
      <div className="row-buttons">
        <button type="submit" disabled={busy || !!wrong || text.trim() === (bio ?? '')}>
          {busy ? t('settings.profile.saving') : t('settings.profile.saveAboutMe')}
        </button>
      </div>
      <FormMessage
        text={problem ?? (saved ? t('settings.profile.aboutMeSaved') : undefined)}
        kind={problem ? 'error' : 'info'}
      />
    </form>
  )
}
