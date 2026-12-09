// SPDX-License-Identifier: AGPL-3.0-only
/** The keyboard shortcuts, listed (Ctrl+/, and in the settings; ADR 0054). */
import { Fragment } from 'react'
import { Dialog } from '../ui/Modal'
import { setShortcutsOpen, useShortcutsOpen } from './helpStore'
import { HELP, keyLabels } from './keys'

export function ShortcutsList() {
  return (
    <div className="shortcuts">
      {HELP.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3>{group.title}</h3>
          <dl>
            {group.items.map((item) => (
              <Fragment key={item.label}>
                <dt>{item.label}</dt>
                <dd>
                  {item.keys.map((k, i) => (
                    <span key={i} className="key-combo">
                      {keyLabels(k).map((label) => (
                        <kbd key={label}>{label}</kbd>
                      ))}
                    </span>
                  ))}
                </dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

export function ShortcutsDialog() {
  if (!useShortcutsOpen()) return null
  return (
    <Dialog title="Keyboard shortcuts" onClose={() => setShortcutsOpen(false)}>
      <ShortcutsList />
    </Dialog>
  )
}
