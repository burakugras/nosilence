// SPDX-License-Identifier: AGPL-3.0-only
import { Icon } from '../ui/Icon'
import { setSwitcherOpen } from './switcherStore'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
// The same text as in the button's name, so the two match (WCAG 2.5.3).
const SHORTCUT = isMac ? '⌘K' : 'Ctrl+K'

/**
 * Opens the quick switcher (ADR 0051), for those who do not know Ctrl+K:
 * a search-like field on Home, an icon in a community's header.
 */
export function SwitcherButton({ compact = false }: { compact?: boolean }) {
  const label = `Find a channel or person (${SHORTCUT})`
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
      // Named by its text, "Find a channel or person Ctrl+K", so what is read
      // is what is seen (WCAG 2.5.3); the shortcut is announced as one too.
      aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
      onClick={() => setSwitcherOpen(true)}
    >
      <span>Find a channel or person</span> <kbd>{SHORTCUT}</kbd>
    </button>
  )
}
