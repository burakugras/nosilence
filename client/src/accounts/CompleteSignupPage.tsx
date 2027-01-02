// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  completeGoogleSignup,
  pendingGoogleSignup,
  type PendingGoogleSignup,
  type User,
} from '../api/accounts'
import { isRefusal } from '../api/http'
import { Field, FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { LoadFailed } from '../ui/LoadFailed'
import { collect, displayNameError } from '../validation'
import { useSubmit } from './useSubmit'

/** After a first Google sign-in: choose a display name and confirm being 18+. */
export function CompleteSignupPage({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useTranslation()
  const [pending, setPending] = useState<PendingGoogleSignup | null>()

  // Expired only when the server says so (ADR 0185).
  const [unheard, setUnheard] = useState(false)

  const load = useCallback(() => {
    pendingGoogleSignup()
      .then(setPending)
      .catch((e: unknown) => (isRefusal(e) ? setPending(null) : setUnheard(true)))
  }, [])
  useEffect(load, [load])

  if (pending === undefined && unheard) return <LoadFailed again={load} />
  if (pending === undefined) return <p role="status">{t('accounts.loading')}</p>
  if (pending === null) {
    return (
      <section>
        <h2>{t('accounts.finishSigningUp')}</h2>
        <p role="alert">{t('accounts.thisSignUpHasExpired')}</p>
        <Link to="/login">{t('accounts.backToSignIn')}</Link>
      </section>
    )
  }

  return (
    <CompleteSignupForm
      pending={pending}
      complete={async (name, adult) => onSignedIn(await completeGoogleSignup(name, adult))}
    />
  )
}

/**
 * The sign-up form of a first-time Google user, on the web page and inside the
 * desktop app (ADR 0014).
 */
export function CompleteSignupForm({
  pending,
  complete,
  onCancel,
}: {
  pending: PendingGoogleSignup
  complete: (displayName: string, adult: boolean) => Promise<void>
  /** Desktop app: back to the sign-in page without creating an account. */
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const [displayName, setDisplayName] = useState(() => (pending.name ?? '').slice(0, 32))
  const [adult, setAdult] = useState(false)
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        display_name: displayNameError(displayName),
        age_confirmed: adult ? undefined : t('accounts.youMustBe18Or'),
      }),
      () => complete(displayName.trim(), adult),
    )
  }

  return (
    <section>
      <h2>{t('accounts.finishSigningUp')}</h2>
      <p>{t('accounts.signedInWithGoogleAs', { email: pending.email })}</p>
      <form className="stack-form" onSubmit={submit} noValidate>
        <Field
          label={t('accounts.displayName')}
          autoComplete="nickname"
          maxLength={64}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.display_name}
        />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            aria-invalid={errors.age_confirmed ? true : undefined}
          />
          {t('accounts.iAm18OrOlder')}
        </label>
        {errors.age_confirmed && <p className="field-error">{errors.age_confirmed}</p>}
        <button type="submit" disabled={busy}>
          {busy ? t('accounts.creating') : t('accounts.createAccount')}
        </button>
        <FormMessage text={message} />
      </form>
      {onCancel && (
        <p>
          <button type="button" className="link-button" onClick={onCancel}>
            {t('accounts.cancel')}
          </button>
        </p>
      )}
    </section>
  )
}
