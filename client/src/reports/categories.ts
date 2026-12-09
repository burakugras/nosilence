// SPDX-License-Identifier: AGPL-3.0-only
/** What a report can be about (ADR 0053), as the apps show it. */
import type { ReportCategory } from '../api/reports'

export const CATEGORIES: { value: ReportCategory; label: string; hint: string }[] = [
  { value: 'spam', label: 'Spam', hint: 'Ads, scams, the same thing over and over' },
  { value: 'harassment', label: 'Harassment', hint: 'Bullying, insults, unwanted contact' },
  { value: 'hate', label: 'Hate', hint: 'Attacks on people for who they are' },
  { value: 'sexual', label: 'Sexual content', hint: 'Explicit or unwanted sexual content' },
  { value: 'violence', label: 'Violence', hint: 'Threats, or cheering on harm' },
  { value: 'other', label: 'Something else', hint: 'Say what in the note' },
]

export const categoryLabel = (c: ReportCategory) =>
  c === 'word_filter' ? 'Word filter' : (CATEGORIES.find((x) => x.value === c)?.label ?? c)
