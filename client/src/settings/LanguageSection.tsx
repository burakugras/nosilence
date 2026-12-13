// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { User } from '../api/accounts'
import { saveLocale } from '../api/profile'
import { FormMessage } from '../components/Field'
import { setLanguage, useLanguage } from '../i18n'
import { LANGUAGE_NAMES, LANGUAGES, type Language } from '../i18n/languages'

/**
 * The app's language (ADR 0084): each named in itself, so anyone finds their
 * own. It changes at once here, and is kept on the account for every device.
 */
export function LanguageSection({ onChange }: { onChange: (user: User) => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [failed, setFailed] = useState(false)

  async function choose(next: Language) {
    setFailed(false)
    await setLanguage(next)
    try {
      onChange(await saveLocale(next))
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      <h2>{t('settings.sections.language')}</h2>
      <p className="muted">{t('settings.language.hint')}</p>
      <fieldset className="stack-form look-form">
        <legend className="visually-hidden">{t('settings.sections.language')}</legend>
        <div className="language-cards">
          {LANGUAGES.map((value) => (
            <label
              key={value}
              lang={value}
              className={
                language === value ? 'level-card language-card on' : 'level-card language-card'
              }
            >
              <input
                type="radio"
                name="language"
                value={value}
                checked={language === value}
                onChange={() => void choose(value)}
              />
              <span className="language-code" aria-hidden="true">
                {value.toUpperCase()}
              </span>
              {LANGUAGE_NAMES[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage reserve={false} text={failed ? t('settings.language.failed') : undefined} />
    </>
  )
}
