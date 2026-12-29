// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app in four languages (ADR 0084), with i18next. Each has all the words
 * (the types see to it), and loads when it is used (ADR 0187). The choice is kept on the
 * device (for the sign-in screens) and on the account (every device, emails).
 */
import i18n from 'i18next'
import { useSyncExternalStore } from 'react'
import { initReactI18next } from 'react-i18next'
import { isLanguage, type Language } from './languages'
import { rememberLanguage, startingLanguage, wordsOf } from './words'

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: {},
  interpolation: { escapeValue: false },
  initAsync: false,
})

/** Translates outside React (validation, toasts); inside, use `useTranslation`. */
export const t = i18n.t.bind(i18n)

export const currentLanguage = (): Language => (isLanguage(i18n.language) ? i18n.language : 'en')

/** Switches the app to `language`, loading its words first. */
export async function setLanguage(language: Language) {
  if (!i18n.hasResourceBundle(language, 'translation'))
    i18n.addResourceBundle(language, 'translation', await wordsOf(language))
  await i18n.changeLanguage(language)
  document.documentElement.lang = language
  rememberLanguage(language)
}

/** Before the first paint: the language chosen on this device, else the device's own (once on). */
export const startLanguage = () => setLanguage(startingLanguage())

const subscribe = (onChange: () => void) => {
  i18n.on('languageChanged', onChange)
  return () => i18n.off('languageChanged', onChange)
}

/** The language in use, kept current. */
export const useLanguage = () => useSyncExternalStore(subscribe, currentLanguage)

export default i18n
