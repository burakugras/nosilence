// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Field } from '../components/Field'
import { copyText } from '../ui/copyText'
import { toast } from '../ui/toasts'

/**
 * Adding a friend (ADR 0168): their username to send a request to, and beside
 * it the user's own to pass on. Opened by the friends page's button.
 */
export function AddFriend({
  id,
  own,
  onAdd,
}: {
  id: string
  own?: string | null
  /** Sends the request; true empties the field. */
  onAdd: (username: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [username, setUsername] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await onAdd(username.trim().replace(/^@/, ''))) setUsername('')
  }

  return (
    <div className="friend-add" id={id}>
      <form onSubmit={submit} noValidate aria-label={t('social.addAFriend2')}>
        <Field
          label={t('social.addAFriendByUsername')}
          placeholder={t('social.username2')}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button type="submit">{t('social.sendRequest')}</button>
      </form>
      {own && <ShareUsername username={own} />}
    </div>
  )
}

/** The user's own @username to pass on (ADR 0068). */
function ShareUsername({ username }: { username: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <aside className="friends-share" aria-labelledby="friends-share-title">
      <h3 id="friends-share-title">{t('social.yourUsername')}</h3>
      {/* A long name is set smaller, so it stays on one line (ADR 0106). */}
      <p
        className={
          'friends-share-name' +
          (username.length > 22 ? ' longest' : username.length > 15 ? ' long' : '')
        }
      >
        @{username}
      </p>
      <button
        type="button"
        className="secondary"
        title={t('social.friendsAddYouWithThis')}
        onClick={async () => {
          if (!(await copyText(`@${username}`))) return
          setCopied(true)
          toast(t('social.usernameCopied'))
        }}
      >
        {copied ? t('social.copied') : t('social.copy')}
      </button>
    </aside>
  )
}
