// SPDX-License-Identifier: AGPL-3.0-only
import { Icon } from '../ui/Icon'
import { setSwitcherOpen } from './switcherStore'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const SHORTCUT = isMac ? '⌘K' : 'Ctrl K'

/**
 * Opens the quick switcher (ADR 0051), for those who do not know Ctrl+K:
 * a search-like field on Home, an icon in a community's header.
 */
export function SwitcherButton({ compact = false }: { compact?: boolean }) {
  const label = `Find a channel or person (${isMac ? 'Cmd' : 'Ctrl'}+K)`
  if (compact)
    return (
      <button
        type="button"
        className="icon-button header-switcher"
        aria-label={label}
        title={label}
        onClick={() => setSwitcherOpen(true)}
      >
        <Icon name="search" />
      </button>
    )
  return (
    <button
      type="button"
      className="switcher-button"
      aria-label={label}
      onClick={() => setSwitcherOpen(true)}
    >
      <span>Find a channel or person</span>
      <kbd>{SHORTCUT}</kbd>
    </button>
  )
}
