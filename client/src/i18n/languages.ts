// SPDX-License-Identifier: AGPL-3.0-only
/** The languages the app speaks (ADR 0084), each named in itself. */
export const LANGUAGES = ['en', 'de', 'tr', 'ru'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  de: 'Deutsch',
  tr: 'Türkçe',
  ru: 'Русский',
}

/** How dates and times are written in each (the 24-hour clock in all four). */
export const DATE_LOCALES: Record<Language, string> = {
  en: 'en-GB',
  de: 'de-DE',
  tr: 'tr-TR',
  ru: 'ru-RU',
}

export const isLanguage = (value: unknown): value is Language =>
  LANGUAGES.includes(value as Language)

/** The device's first language that the app speaks; English otherwise. */
export function deviceLanguage(tags: readonly string[] = navigator.languages ?? []): Language {
  for (const tag of [...tags, navigator.language]) {
    const base = tag?.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return 'en'
}
