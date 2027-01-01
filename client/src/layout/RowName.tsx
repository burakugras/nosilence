// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'

/**
 * A side list row's name. `label` is what it is called in full, with its count
 * ("general, 2 unread"): hidden text, not aria-label, because a label that
 * leaves out the count drawn next to the name disagrees with what is seen
 * (WCAG 2.5.3, ADR 0156).
 */
export function RowName({ name, label }: { name: string; label: string }) {
  if (label === name)
    return (
      <span className="name" title={name}>
        {name}
      </span>
    )
  return (
    <>
      <span className="name" title={name} aria-hidden="true">
        {name}
      </span>
      <span className="visually-hidden">{label}</span>
    </>
  )
}

/** A pencil on a row whose message is written but not sent (ADR 0158); the row's label says it in words. */
export function DraftMark() {
  const { t } = useTranslation()
  return (
    <span className="draft-mark" title={t('layout.draft')} aria-hidden="true">
      <Icon name="edit" />
    </span>
  )
}
