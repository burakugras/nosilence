// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app in four languages (ADR 0084), with i18next. English is built in and
 * is the fallback; the others load when chosen. The choice is kept on the
 * device (for the sign-in screens) and on the account (every device, emails).
 */
import i18n from 'i18next'
import { useSyncExternalStore } from 'react'
import { initReactI18next } from 'react-i18next'
import { deviceLanguage, isLanguage, type Language } from './languages'
import en, { type Messages } from './locales/en'

const KEY = 'nosilence.language'

/**
 * Whether a device without a choice follows its own language. Off while the
 * screens are translated area by area (ADR 0084), so nobody lands on half
 * English, half their own language; only a choice in Settings switches.
 */
export const FOLLOW_DEVICE = false

const loaders: Record<Exclude<Language, 'en'>, () => Promise<{ default: Messages }>> = {
  de: () => import('./locales/de'),
  tr: () => import('./locales/tr'),
  ru: () => import('./locales/ru'),
}

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
  initAsync: false,
})

/** Translates outside React (validation, toasts); inside, use `useTranslation`. */
export const t = i18n.t.bind(i18n)

export const currentLanguage = (): Language => (isLanguage(i18n.language) ? i18n.language : 'en')

/** Switches the app to `language`, loading its words first. */
export async function setLanguage(language: Language) {
  if (language !== 'en' && !i18n.hasResourceBundle(language, 'translation')) {
    const words = (await loaders[language]()).default
    i18n.addResourceBundle(language, 'translation', words)
  }
  await i18n.changeLanguage(language)
  document.documentElement.lang = language
  try {
    localStorage.setItem(KEY, language)
  } catch {
    // Storage off: the choice lasts for this window.
  }
}

/** Before the first paint: the language chosen on this device, else the device's own (once on). */
export function startLanguage() {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(KEY)
  } catch {
    // Storage off: follow the device.
  }
  return setLanguage(isLanguage(stored) ? stored : FOLLOW_DEVICE ? deviceLanguage() : 'en')
}

const subscribe = (onChange: () => void) => {
  i18n.on('languageChanged', onChange)
  return () => i18n.off('languageChanged', onChange)
}

/** The language in use, kept current. */
export const useLanguage = () => useSyncExternalStore(subscribe, currentLanguage)

export default i18n
