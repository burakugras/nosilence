// SPDX-License-Identifier: AGPL-3.0-only

/**
 * A side list row's name. `label` is what it is called in full, with its count
 * ("general, 2 unread"): hidden text, not aria-label, because a label that
 * leaves out the count drawn next to the name disagrees with what is seen
 * (WCAG 2.5.3, ADR 0156).
 */
export function RowName({ name, label }: { name: string; label: string }) {
  if (label === name) return <span className="name">{name}</span>
  return (
    <>
      <span className="name" aria-hidden="true">
        {name}
      </span>
      <span className="visually-hidden">{label}</span>
    </>
  )
}
