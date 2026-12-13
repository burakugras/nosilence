// SPDX-License-Identifier: AGPL-3.0-only
// Keys are checked against the English words (ADR 0084).
import 'i18next'
import type en from './locales/en'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof en }
  }
}
