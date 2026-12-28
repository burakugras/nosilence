// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One choice from a few, each a card with a name and a line under it
 * (ADR 0075), as in notifications and reports: the radio is hidden, the
 * whole card is the choice. Its legend is a section title.
 */
import type { ReactNode } from 'react'

export type Choice<T extends string> = {
  value: T
  label: string
  hint?: string
  disabled?: boolean
}

export function ChoiceCards<T extends string>({
  legend,
  name,
  choices,
  value,
  onChange,
  children,
}: {
  legend: string
  name: string
  choices: Choice<T>[]
  value: T
  onChange: (value: T) => void
  /** Notes under the cards. */
  children?: ReactNode
}) {
  return (
    <fieldset className="choice-cards">
      <legend className="setting-heading">{legend}</legend>
      <div className="level-cards">
        {choices.map((c) => (
          <label
            key={c.value}
            className={['level-card', value === c.value && 'on', c.disabled && 'disabled']
              .filter(Boolean)
              .join(' ')}
          >
            <input
              type="radio"
              name={name}
              value={c.value}
              checked={value === c.value}
              disabled={c.disabled}
              onChange={() => onChange(c.value)}
            />
            <span className="level-text">
              <span className="level-label">{c.label}</span>
              {/* A space, so a screen reader does not run the two together. */}{' '}
              {c.hint && <span className="level-hint">{c.hint}</span>}
            </span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  )
}
