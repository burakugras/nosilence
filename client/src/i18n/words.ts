// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each language's words are a file of their own (ADR 0187), and only the one in
 * use is fetched. Without i18next here: main.tsx asks for them first of all.
 */
import { loadCode } from '../loadCode'
import { deviceLanguage, isLanguage, type Language } from './languages'
import type { Messages } from './locales/en'

const KEY = 'nosilence.language'

const files: Record<Language, () => Promise<{ default: Messages }>> = {
  en: () => import('./locales/en'),
  de: () => import('./locales/de'),
  tr: () => import('./locales/tr'),
  ru: () => import('./locales/ru'),
}

export const wordsOf = async (language: Language) => (await loadCode(files[language])).default

/** The language chosen on this device, else the device's own (once on). */
export function startingLanguage(): Language {
  try {
    const stored = localStorage.getItem(KEY)
    if (isLanguage(stored)) return stored
  } catch {
    // Storage off: follow the device.
  }
  return deviceLanguage()
}

export function rememberLanguage(language: Language) {
  try {
    localStorage.setItem(KEY, language)
  } catch {
    // Storage off: the choice lasts for this window.
  }
}
