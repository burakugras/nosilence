// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/** What a report can be about (ADR 0053), as the apps show it. */
import type { ReportCategory } from '../api/reports'

export const CATEGORIES = (
  ['spam', 'harassment', 'hate', 'sexual', 'violence', 'other'] as const
).map((value): { value: ReportCategory; label: string; hint: string } => ({
  value,
  // Getters: the words follow the language at the time they are shown.
  get label() {
    return t(`reports.category_${value}`)
  },
  get hint() {
    return t(`reports.categoryHint_${value}`)
  },
}))

export const categoryLabel = (c: ReportCategory) =>
  c === 'word_filter'
    ? t('reports.wordFilter')
    : (CATEGORIES.find((x) => x.value === c)?.label ?? c)
