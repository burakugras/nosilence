// SPDX-License-Identifier: AGPL-3.0-only
import { useId, type InputHTMLAttributes } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
}

/** Labelled input with an accessible error message. */
export function Field({ label, error, ...input }: Props) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...input}
      />
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
    </>
  )
}

/**
 * Form-level message: errors are announced to screen readers. It keeps a line
 * of its own even when empty, so a message appearing or changing does not push
 * what is below it; `reserve={false}` where nothing is below (a popover's end).
 */
export function FormMessage({
  text,
  kind = 'error',
  reserve = true,
  id,
}: {
  text?: string
  kind?: 'error' | 'info'
  reserve?: boolean
  /** For a field's `aria-describedby`. */
  id?: string
}) {
  const message = text ? (
    <p
      id={id}
      className={kind === 'error' ? 'form-message' : 'form-info'}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      {text}
    </p>
  ) : null
  return reserve ? <div className="message-slot">{message}</div> : message
}
