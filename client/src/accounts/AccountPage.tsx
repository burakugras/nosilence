// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  deleteAccount,
  deletionPreview,
  downloadMyData,
  type DeletionPreview,
} from '../api/account'
import { passwordKeys } from '../keys/passwordKeys'
import { forgetFavoriteGifs } from '../gifs/favorites'
import type { User } from '../api/accounts'
import { listMembers, type Member } from '../api/communities'
import { ApiError } from '../api/http'
import { choosable } from '../communities/roles'
import { Field, FormMessage } from '../components/Field'
import { confirmAction } from '../ui/confirm'

type Props = {
  user: User
  /** The account is gone: forget the user and go to sign-in. */
  onDeleted: () => void
  onSignOut?: () => void
}

export function AccountPage({ user, onDeleted, onSignOut }: Props) {
  const { t } = useTranslation()
  return (
    <section>
      <h2>{t('accounts.account')}</h2>
      <p>
        {user.display_name} · <span className="muted">{user.email}</span>
      </p>
      {onSignOut && (
        <button type="button" className="secondary" onClick={onSignOut}>
          {t('accounts.signOut')}
        </button>
      )}
      <DownloadData />
      <DeleteAccount user={user} onDeleted={onDeleted} />
    </section>
  )
}

function DownloadData() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function download() {
    setBusy(true)
    setMessage(undefined)
    try {
      await downloadMyData()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('accounts.couldNotDownloadYourData'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h3>{t('accounts.yourData')}</h3>
      <p>{t('accounts.downloadEverythingWeHoldAbout')}</p>
      <button type="button" disabled={busy} onClick={() => void download()}>
        {busy ? t('accounts.preparing') : t('accounts.downloadMyData')}
      </button>
      <FormMessage text={message} />
    </>
  )
}

function DeleteAccount({ user, onDeleted }: Props) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState<DeletionPreview>()
  const [confirmEmail, setConfirmEmail] = useState('')
  const [password, setPassword] = useState('')
  const [deleteMessages, setDeleteMessages] = useState(false)
  // Owned community id => chosen members (empty: delete the community).
  const [handOver, setHandOver] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [message, setMessage] = useState<string>()

  useEffect(() => {
    deletionPreview()
      .then(setPreview)
      .catch(() => setMessage(t('accounts.couldNotLoadWhatDeleting')))
  }, [t])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setErrors({})
    setMessage(undefined)
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      setErrors({ confirm_email: t('accounts.typeYourEmailAddressExactly') })
      return
    }
    if (!(await confirmAction(t('accounts.deleteYourAccountForGood'), t('accounts.deleteAccount'))))
      return

    setBusy(true)
    try {
      await deleteAccount({
        confirm_email: confirmEmail,
        // The login key derived from the password, as when signing in (ADR 0029).
        ...(preview?.needs_password && user.key_salt
          ? { password: (await passwordKeys(password, user.key_salt)).login }
          : {}),
        delete_messages: deleteMessages,
        hand_over: Object.fromEntries(
          Object.entries(handOver)
            .map(([id, picks]) => [id, picks.filter(Boolean)] as const)
            .filter(([, picks]) => picks.length > 0),
        ),
      })
      forgetFavoriteGifs(user.id)
      onDeleted()
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors({ confirm_email: e.field('confirm_email'), password: e.field('password') })
        setMessage(e.message)
      } else {
        setMessage(t('accounts.couldNotDeleteTheAccount'))
      }
      setBusy(false)
    }
  }

  const owned = preview?.owned_communities ?? []

  return (
    <form
      className="stack-form danger-zone"
      onSubmit={submit}
      noValidate
      aria-label={t('accounts.deleteAccount')}
    >
      <h3>{t('accounts.deleteAccount')}</h3>
      <p>{t('accounts.downloadYourDataFirstIf')}</p>
      {owned.length > 0 && (
        <div role="alert">
          <p>{t('accounts.communitiesYouOwnOfferEach')}</p>
          <ul className="plain-list">
            {owned.map((c) => (
              <li key={c.id} className="hand-over">
                <span>
                  {c.name}{' '}
                  <span className="muted">
                    ({t('communities.memberCount', { count: c.member_count })})
                  </span>
                </span>
                <HandOverPicker
                  communityId={c.id}
                  selfId={user.id}
                  picks={handOver[c.id] ?? ['', '', '']}
                  onChange={(picks) => setHandOver((h) => ({ ...h, [c.id]: picks }))}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="checkbox">
        <input
          type="checkbox"
          checked={deleteMessages}
          onChange={(e) => setDeleteMessages(e.target.checked)}
        />{' '}
        {t('accounts.alsoDeleteMyMessagesIn')}
      </label>
      <p className="muted">
        {deleteMessages ? t('accounts.yourMessagesWillBeRemoved') : t('accounts.keepMessages')}{' '}
        {t('accounts.signInRecordsAreKept')}
      </p>
      <Field
        label={t('accounts.typeYourEmailToConfirm')}
        type="email"
        autoComplete="off"
        value={confirmEmail}
        onChange={(e) => setConfirmEmail(e.target.value)}
        error={errors.confirm_email}
      />
      {preview?.needs_password && (
        <Field
          label={t('accounts.password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
      )}
      <button type="submit" className="danger" disabled={busy || !preview}>
        {busy ? t('accounts.deleting') : t('accounts.deleteMyAccount')}
      </button>
      <FormMessage text={message} />
    </form>
  )
}

/** Up to three members of an owned community to offer it to; none means delete it. */
function HandOverPicker({
  communityId,
  selfId,
  picks,
  onChange,
}: {
  communityId: string
  selfId: string
  picks: string[]
  onChange: (picks: string[]) => void
}) {
  const { t } = useTranslation()
  const [members, setMembers] = useState<Member[]>()
  const [unheard, setUnheard] = useState(false)

  const load = useCallback(() => {
    listMembers(communityId)
      .then((list) => setMembers(list.filter((m) => m.user_id !== selfId)))
      .catch(() => setUnheard(true))
  }, [communityId, selfId])
  useEffect(load, [load])

  // Never "no one to hand it to" for a list that did not come (ADR 0185).
  if (!members)
    return unheard ? (
      <span className="muted" role="status">
        {t('ui.couldNotLoad')}.{' '}
        <button type="button" className="link-button" onClick={load}>
          {t('ui.tryAgain')}
        </button>
      </span>
    ) : (
      <span className="muted">{t('ui.loading')}</span>
    )
  if (members.length === 0)
    return <span className="muted">{t('accounts.noOtherMembersItWill')}</span>

  // What happens, in words, under the choices (ADR 0095).
  const chosen = picks
    .filter(Boolean)
    .map((id) => members.find((m) => m.user_id === id)?.display_name)
    .filter((n): n is string => !!n)

  return (
    <span className="hand-over-choice">
      <span className="hand-over-picks">
        {picks.map((value, i) => (
          <label key={i} className="hand-over-pick">
            <span className="hand-over-label" aria-hidden="true">
              {t('accounts.choiceShort', { value: i + 1 })}
            </span>
            <select
              aria-label={t('accounts.choiceForThisCommunity', { value: i + 1 })}
              value={value}
              onChange={(e) => onChange(picks.map((v, j) => (j === i ? e.target.value : v)))}
            >
              <option value="">
                {i === 0 ? t('accounts.nobodyDeleteIt') : t('accounts.nobody')}
              </option>
              {choosable(members, picks, i).map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </span>
      <span className="hand-over-outcome">
        {chosen.length === 0
          ? t('accounts.outcomeDeleted')
          : t('accounts.outcomeOffered', { names: chosen.join(' → ') })}
      </span>
    </span>
  )
}
