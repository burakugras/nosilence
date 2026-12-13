// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A setting that is on or off (ADR 0075): its name, and under it in a
 * smaller line what it means, in place of a long label with parentheses.
 */
export function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className={disabled ? 'toggle-row off' : 'toggle-row'}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="level-text">
        <span className="level-label">{label}</span>
        {/* A space, so a screen reader does not run the two together. */}{' '}
        {hint && <span className="level-hint">{hint}</span>}
      </span>
    </label>
  )
}
