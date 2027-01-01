// SPDX-License-Identifier: AGPL-3.0-only
import type { CSSProperties, InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> & {
  value: number
  min: number
  max: number
}

/**
 * A slider in the theme's colours (ADR 0210). Most browsers cannot draw the
 * part up to the knob by themselves: `--at` says how far it is, 0 to 1.
 */
export function Slider({ value, min, max, style, ...input }: Props) {
  const at = Math.min(1, Math.max(0, (value - min) / (max - min)))
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      style={{ ...style, '--at': at } as CSSProperties}
      {...input}
    />
  )
}
