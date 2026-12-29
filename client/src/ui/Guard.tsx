// SPDX-License-Identifier: AGPL-3.0-only
import { Component, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from './EmptyState'
import { toast } from './toasts'

type Props = {
  children: ReactNode
  /** What stands in for the broken part; `again` tries it once more. */
  instead: (again: () => void) => ReactNode
  /** Another value (another page) starts afresh. */
  resetKey?: unknown
  /** Told once for each failure. */
  onFailed?: () => void
}
type State = { failed: boolean; resetKey: unknown }

/**
 * Keeps a failure to the part it happened in (ADR 0183). Without it, an error
 * while drawing any part takes the whole page away, and a call with it.
 *
 * React writes the error to the browser's console, which stays on the device;
 * nothing is sent anywhere.
 */
export class Guard extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.resetKey) return null
    return { failed: false, resetKey: props.resetKey }
  }

  componentDidCatch() {
    this.props.onFailed?.()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return this.props.instead(() => this.setState({ failed: false }))
  }
}

const reload = () => window.location.reload()

/** In the place of a page or a column that could not be shown. */
export function BrokenPart({ again, whole }: { again: () => void; whole?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="broken-part" role="alert">
      <EmptyState>
        <p>
          <strong>{t('ui.partFailed')}</strong>
        </p>
        {!whole && <p>{t('ui.partFailedHint')}</p>}
        <div className="row-buttons">
          <button type="button" onClick={again}>
            {t('ui.tryAgain')}
          </button>
          <button type="button" className="secondary" onClick={reload}>
            {t('ui.reloadTheApp')}
          </button>
        </div>
      </EmptyState>
    </div>
  )
}

/**
 * A part of the page, with words and a way on in its place when it fails.
 * `whole`: it is all there is, so nothing is said of the rest.
 */
export function PartGuard({
  children,
  resetKey,
  whole,
}: {
  children: ReactNode
  resetKey?: unknown
  whole?: boolean
}) {
  return (
    <Guard resetKey={resetKey} instead={(again) => <BrokenPart again={again} whole={whole} />}>
      {children}
    </Guard>
  )
}

/** A dialog that fails closes and says so. Give it a `key` for each dialog. */
export function DialogGuard({ children, close }: { children: ReactNode; close: () => void }) {
  const { t } = useTranslation()
  return (
    <Guard
      instead={() => null}
      onFailed={() => {
        close()
        toast(t('ui.partFailed'), 'error')
      }}
    >
      {children}
    </Guard>
  )
}
