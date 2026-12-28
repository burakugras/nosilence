// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { ToggleRow } from '../ui/ToggleRow'
import { useState, type FormEvent } from 'react'
import type { User } from '../api/accounts'
import { ApiError } from '../api/http'
import { setUsername, updatePrivacy } from '../api/social'
import { FormMessage } from '../components/Field'
import { setShowTyping, useShowTyping } from '../typing/typingSetting'
import { setPreviewsOn, usePreviewsOn } from '../links/preview'
import { setYouTubeAllowed, useYouTubeAllowed } from '../watch/youtube'
import { usernameError, usernameRules } from '../validation'
import { formatDate } from '../ui/dates'

/** Settings: the username, and who may send requests or start a conversation (ADR 0015). */
export function PrivacySection({ user, onChange }: { user: User; onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(user.username ?? '')
  const [message, setMessage] = useState<string>()
  const showTyping = useShowTyping()
  const linkPreviews = usePreviewsOn()
  const youTubeAllowed = useYouTubeAllowed()

  async function save(action: () => Promise<User>) {
    setMessage(undefined)
    try {
      onChange(await action())
    } catch (e) {
      setMessage(
        e instanceof ApiError ? (e.field('username') ?? e.message) : t('social.couldNotSave'),
      )
    }
  }

  // A username changes at most once a week; until then the field says when
  // (the server sends the date only while it is still ahead).
  const nextChange = user.username_changeable_at ? new Date(user.username_changeable_at) : null
  const locked = !!nextChange

  function rename(event: FormEvent) {
    event.preventDefault()
    const problem = usernameError(name)
    if (problem) return setMessage(problem)
    void save(() => setUsername(name.trim()))
  }

  return (
    <section aria-label={t('social.privacy')} className="stack-form">
      <h2>{t('social.usernameAndPrivacy')}</h2>
      <form
        className="inline-form username-form"
        onSubmit={rename}
        aria-label={t('social.username')}
      >
        <label htmlFor="username">{t('social.username')}</label>
        <input
          id="username"
          maxLength={32}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={locked || name.trim() === (user.username ?? '')}>
          {t('social.changeUsername')}
        </button>
      </form>
      <p className="muted">
        {locked && nextChange
          ? t('social.youCanChangeYourUsername', { value: formatDate(nextChange) })
          : t('social.youCanChangeItOnce', { value: usernameRules() })}
      </p>
      <label className="stack-label">
        {t('social.whoCanSendYouFriend')}
        <select
          value={user.friend_requests_from ?? 'everyone'}
          onChange={(e) =>
            void save(() =>
              updatePrivacy({
                friend_requests_from: e.target.value as User['friend_requests_from'],
              }),
            )
          }
        >
          <option value="everyone">{t('social.everyone')}</option>
          <option value="communities">{t('social.onlyPeopleInMyCommunities')}</option>
        </select>
      </label>
      <div className="toggle-rows">
        <ToggleRow
          label={t('social.peopleInMyCommunitiesCan')}
          hint={t('social.friendsAlwaysCan')}
          checked={user.community_members_can_message ?? true}
          onChange={(on) => void save(() => updatePrivacy({ community_members_can_message: on }))}
        />
        <ToggleRow
          label={t('social.showOthersWhenIM')}
          hint={t('social.neverWhileYouAreInvisible')}
          checked={showTyping}
          onChange={setShowTyping}
        />
        <ToggleRow
          label={t('social.makePreviewsForLinksI')}
          hint={t('social.fetchedByThisAppNever')}
          checked={linkPreviews}
          onChange={setPreviewsOn}
        />
        <ToggleRow
          label={t('social.askBeforeOpeningYouTube')}
          hint={t('social.youTubeSeesYourIp')}
          checked={!youTubeAllowed}
          onChange={(on) => setYouTubeAllowed(!on)}
        />
      </div>
      <FormMessage text={message} />
    </section>
  )
}
