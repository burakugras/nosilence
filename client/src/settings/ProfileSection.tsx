// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import type { User } from '../api/accounts'
import { removeAvatar, saveDisplayName, uploadAvatar } from '../api/profile'
import { useSubmit } from '../accounts/useSubmit'
import { Field, FormMessage } from '../components/Field'
import { collect, displayNameError, MAX_NAME } from '../validation'
import { setMyProfile, useMyProfile } from '../presence/myProfile'
import { Avatar, FigureBand } from '../ui/Avatar'
import { PictureEditor } from '../ui/PictureEditor'
import { BioForm } from './BioForm'
import { LookSetting } from './LookSetting'

/**
 * Profile picture (ADR 0017): choose a photo, place it in the circle, save.
 * Below it the card's pattern and colour (ADR 0160), the display name (ADR
 * 0106) and a few words about oneself.
 */
export function ProfileSection({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const profile = useMyProfile()

  function done(updated: User) {
    setMyProfile(updated)
    onChange(updated)
  }

  return (
    <>
      <h2>{t('settings.profile.profile')}</h2>
      <p className="muted">{t('settings.profile.yourPictureIsSeenBy')}</p>
      <PictureEditor
        has={!!profile.avatar}
        onSave={async (image) => done(await uploadAvatar(image))}
        onRemove={async () => done(await removeAvatar())}
      >
        {/* How others see the user (ADR 0068): their colours, picture and names. */}
        <figure className="profile-card" aria-label={t('settings.profile.howOthersSeeYou')}>
          <FigureBand id={user.id} className="profile-card-banner" />
          <Avatar id={user.id} name={user.display_name} avatar={profile.avatar} size="large" />
          <figcaption>
            <strong>{user.display_name}</strong>
            {user.username && <span className="muted">@{user.username}</span>}
            {profile.status_text && (
              <span className="profile-card-status">{profile.status_text}</span>
            )}
            {profile.bio && <span className="profile-card-bio">{profile.bio}</span>}
          </figcaption>
        </figure>
      </PictureEditor>
      <LookSetting user={user} onSaved={done} />
      <DisplayNameForm user={user} onChange={onChange} />
      <BioForm onSaved={done} />
    </>
  )
}

/** The name others see (ADR 0106); the @username is changed elsewhere. */
function DisplayNameForm({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(user.display_name)
  // Changed on another device: a name not touched here follows (ADR 0215).
  const [seen, setSeen] = useState(user.display_name)
  if (seen !== user.display_name) {
    setSeen(user.display_name)
    if (name === seen) setName(user.display_name)
  }
  const [saved, setSaved] = useState(false)
  const { busy, errors, message, run } = useSubmit()
  const unchanged = name.trim() === user.display_name

  function submit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    void run(collect({ display_name: displayNameError(name) }), async () => {
      const updated = await saveDisplayName(name.trim())
      setMyProfile(updated)
      onChange(updated)
      setName(updated.display_name)
      setSaved(true)
    })
  }

  return (
    <form className="stack-form display-name-form" onSubmit={submit} noValidate>
      <h3>{t('settings.profile.displayName')}</h3>
      <Field
        label={t('settings.profile.theNameOthersSee')}
        value={name}
        maxLength={MAX_NAME}
        autoComplete="nickname"
        onChange={(e) => {
          setName(e.target.value)
          setSaved(false)
        }}
        error={errors.display_name}
      />
      <div className="row-buttons">
        <button type="submit" disabled={busy || unchanged}>
          {busy ? t('settings.profile.saving') : t('settings.profile.saveName')}
        </button>
      </div>
      {/* One line for both: an error or the saved note, in the same place. */}
      <FormMessage
        text={message ?? (saved ? t('settings.profile.nameSaved') : undefined)}
        kind={message ? 'error' : 'info'}
      />
    </form>
  )
}
