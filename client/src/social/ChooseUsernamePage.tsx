// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { useSubmit } from '../accounts/useSubmit'
import type { User } from '../api/accounts'
import { setUsername } from '../api/social'
import { Field, FormMessage } from '../components/Field'
import { collect, usernameError, usernameRules } from '../validation'

/** Everyone picks a unique username once (ADR 0015); friends find each other by it. */
export function ChooseUsernamePage({ user, onDone }: { user: User; onDone: (user: User) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(collect({ username: usernameError(name) }), async () =>
      onDone(await setUsername(name.trim())),
    )
  }

  return (
    <section>
      <h2>{t('social.chooseAUsername')}</h2>
      <p>
        <Trans
          i18nKey="social.chooseIntro"
          values={{ name: user.display_name, example: t('social.ayse') }}
          components={{ kbd: <kbd /> }}
        />
      </p>
      <form className="stack-form" onSubmit={submit} noValidate>
        <Field
          label={t('social.username')}
          autoComplete="username"
          maxLength={32}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.username}
        />
        <p className="muted">{usernameRules()}</p>
        <button type="submit" disabled={busy}>
          {busy ? t('social.saving') : t('social.saveUsername')}
        </button>
        <FormMessage text={message} />
      </form>
    </section>
  )
}
