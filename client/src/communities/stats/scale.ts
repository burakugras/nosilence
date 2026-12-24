// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage } from '../../i18n'
import { DATE_LOCALES } from '../../i18n/languages'

/**
 * The top of a chart's scale: the largest value rounded up to 1, 2, 2.5 or 5
 * times a power of ten (2.5 only from 10 up, so the top stays whole).
 */
export function niceMax(values: number[]): number {
  const max = Math.max(0, ...values)
  if (max <= 1) return 1
  const power = 10 ** Math.floor(Math.log10(max))
  const steps = power >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]
  const step = steps.find((m) => m * power >= max) ?? 10
  return step * power
}

/** A `YYYY-MM-DD` day as a local date (not midnight UTC). */
export function localDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Minutes as hours with one decimal, or minutes under an hour. */
export function hoursOf(minutes: number): { value: number; unit: 'h' | 'min' } {
  return minutes < 60
    ? { value: Math.round(minutes), unit: 'min' }
    : { value: Math.round(minutes / 6) / 10, unit: 'h' }
}

/** A number as the app's language writes it ("1,680", "1.680"). */
export const formatNumber = (n: number) =>
  new Intl.NumberFormat(DATE_LOCALES[currentLanguage()]).format(n)
