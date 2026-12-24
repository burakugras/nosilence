// SPDX-License-Identifier: AGPL-3.0-only
import { useId, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { niceMax } from './scale'

export type Bar = { key: string; label: string; value: number }

/**
 * One series of columns (ADR 0132): thin bars in the accent colour from one
 * baseline, a hairline at the top of the scale, a few labels under it. The
 * pointer or the arrow keys (once focused) show a bar's value; every value is
 * also in the table under it.
 */
export function BarChart({
  title,
  summary,
  bars,
  format,
  ticks,
}: {
  title: string
  summary: string
  bars: Bar[]
  /** A value as said in the tooltip and the table ("12 messages"). */
  format: (value: number) => string
  /** Which bars get a label under the chart. */
  ticks: number[]
}) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number>()
  const top = niceMax(bars.map((b) => b.value))
  const titleId = useId()
  const n = bars.length

  function onKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (step) {
      e.preventDefault()
      setActive((i) => Math.min(n - 1, Math.max(0, (i ?? (step > 0 ? -1 : n)) + step)))
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      setActive(e.key === 'Home' ? 0 : n - 1)
    }
  }

  const shown = active === undefined ? undefined : bars[active]
  return (
    <figure className="stat-chart" aria-labelledby={titleId}>
      <figcaption>
        <h3 id={titleId}>{title}</h3>
        <span className="muted">{summary}</span>
      </figcaption>
      <div
        className="stat-plot"
        tabIndex={0}
        role="img"
        aria-label={`${title}: ${summary}`}
        onKeyDown={onKey}
        onBlur={() => setActive(undefined)}
        onPointerLeave={() => setActive(undefined)}
      >
        <span className="stat-top" aria-hidden="true">
          {top}
        </span>
        <div className="stat-bars" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {bars.map((b, i) => (
            <div
              key={b.key}
              className={i === active ? 'stat-col on' : 'stat-col'}
              onPointerEnter={() => setActive(i)}
            >
              {b.value > 0 && (
                <span className="stat-bar" style={{ height: `${(b.value / top) * 100}%` }} />
              )}
            </div>
          ))}
        </div>
        {shown && (
          <div
            className="stat-tip"
            aria-hidden="true"
            style={{ left: `${((active! + 0.5) / n) * 100}%` }}
          >
            <strong>{format(shown.value)}</strong>
            <span>{shown.label}</span>
          </div>
        )}
      </div>
      {/* The arrow keys' bar, said aloud. */}
      <span className="visually-hidden" aria-live="polite">
        {shown ? `${shown.label}: ${format(shown.value)}` : ''}
      </span>
      <div className="stat-axis" aria-hidden="true">
        {ticks.map((i) => (
          <span key={i} style={{ left: `${((i + 0.5) / n) * 100}%` }}>
            {bars[i]?.label}
          </span>
        ))}
      </div>
      <details className="stat-table">
        <summary>{t('stats.showAsATable')}</summary>
        <table>
          <tbody>
            {bars.map((b) => (
              <tr key={b.key}>
                <th scope="row">{b.label}</th>
                <td>{format(b.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
