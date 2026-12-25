// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/** The keyboard shortcuts, listed (Ctrl+/, and in the settings; ADR 0054). */
import { Fragment, useRef } from 'react'
import { Dialog } from '../ui/Modal'
import { useScrollEdges } from '../ui/scrollEdges'
import { setShortcutsOpen, useShortcutsOpen } from './helpStore'
import { helpGroups, keyLabels } from './keys'

/**
 * The shortcuts by group. In its own dialog the list scrolls, so it takes
 * focus: arrow keys and Page Down read the rest. In Settings the section
 * scrolls instead and the list is part of it (ADR 0108).
 */
export function ShortcutsList({ scrolls = true }: { scrolls?: boolean }) {
  const { t } = useTranslation()
  // In its own dialog the list's foot fades while more is below (ADR 0144).
  const box = useRef<HTMLDivElement>(null)
  useScrollEdges(box)
  return (
    <div
      ref={scrolls ? box : undefined}
      className={scrolls ? 'shortcuts scrolls fade-foot' : 'shortcuts'}
      role="region"
      aria-label={t('shortcuts.keyboardShortcuts')}
      tabIndex={scrolls ? 0 : undefined}
    >
      {helpGroups().map((group) => (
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
  const { t } = useTranslation()
  if (!useShortcutsOpen()) return null
  return (
    <Dialog title={t('shortcuts.keyboardShortcuts')} onClose={() => setShortcutsOpen(false)}>
      <ShortcutsList />
    </Dialog>
  )
}
