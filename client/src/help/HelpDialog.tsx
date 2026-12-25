// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useId, useMemo, useState, useEffect, type KeyboardEvent } from 'react'
import { communitiesNow } from '../communities/communityList'
import { navigate, useLocation } from '../router'
import { openCommunitySettings, openUserSettings } from '../settings/settingsDialog'
import { setShortcutsOpen } from '../shortcuts/helpStore'
import { Dialog } from '../ui/Modal'
import { Icon } from '../ui/Icon'
import {
  findFeatures,
  GROUPS,
  mayOpen,
  textOf,
  titleOf,
  type Action,
  type Feature,
} from './features'
import { setHelpOpen, toggleHelp, useHelpOpen } from './helpStore'

/** The help (ADR 0137): what the app does, found by a word, and a way there. */
export function HelpDialog() {
  return useHelpOpen() ? <HelpPanel /> : null
}

/** The help's button, by the app's name (F1 too). */
export function HelpButton() {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="icon-button help-button"
      aria-label={t('help.openHelp')}
      title={t('help.openHelp')}
      aria-keyshortcuts="F1"
      onClick={toggleHelp}
    >
      <Icon name="help" />
    </button>
  )
}

function HelpPanel() {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const path = useLocation().path
  const communityId = /^\/c\/([0-9a-f-]{36})/.exec(path)?.[1]
  const role = communityId ? communitiesNow()?.find((c) => c.id === communityId)?.role : undefined

  const found = useMemo(() => findFeatures(typed), [typed])
  // Without a word, by group; with one, the best first.
  const rows = useMemo(
    () => (typed.trim() ? found : GROUPS.flatMap((g) => found.filter((f) => f.group === g))),
    [found, typed],
  )
  const current = Math.min(active, Math.max(rows.length - 1, 0))
  const optionId = (i: number) => `${listId}-${i}`
  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView?.({ block: 'nearest' })
  })

  const close = () => setHelpOpen(false)
  function run(action: Action) {
    close()
    if (action.kind === 'user') openUserSettings(action.section)
    else if (action.kind === 'community' && communityId)
      openCommunitySettings(communityId, action.section)
    else if (action.kind === 'page') navigate(action.path)
    else if (action.kind === 'shortcuts') setShortcutsOpen(true)
  }
  const usable = (f: Feature | undefined) => !!f && mayOpen(f.action, role)

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (rows.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + rows.length) % rows.length)
    } else if (e.key === 'Home' && rows.length) {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End' && rows.length) {
      e.preventDefault()
      setActive(rows.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const f = rows[current]
      if (f && usable(f)) run(f.action!)
    }
  }

  const option = (f: Feature, i: number) => {
    const open = usable(f)
    const forOwner = f.action?.kind === 'community' && !open
    return (
      <li
        key={f.id}
        id={optionId(i)}
        role="option"
        aria-selected={i === current}
        aria-disabled={open ? undefined : true}
        className={open ? 'help-row' : 'help-row still'}
        onMouseMove={() => i !== current && setActive(i)}
        onClick={() => open && run(f.action!)}
      >
        <span className="help-icon" aria-hidden="true">
          <Icon name={f.icon} />
        </span>
        <span className="help-words">
          <strong>{titleOf(f)}</strong>
          <span className="help-text">{textOf(f)}</span>
          {forOwner && (
            <span className="help-note">
              {f.action?.kind === 'community' && f.action.role === 'owner'
                ? t('help.inACommunityYouOwn')
                : t('help.inACommunityYouModerate')}
            </span>
          )}
        </span>
        {open && (
          <span className="help-go" aria-hidden="true">
            {t('help.open')}
            <Icon name="chevron" />
          </span>
        )}
      </li>
    )
  }

  return (
    <Dialog title={t('help.title')} onClose={close} className="help-dialog">
      <p className="muted help-intro">{t('help.intro')}</p>
      <div className="help-field">
        <Icon name="search" />
        <input
          role="combobox"
          aria-label={t('help.searchLabel')}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rows.length > 0 ? optionId(current) : undefined}
          placeholder={t('help.searchPlaceholder')}
          value={typed}
          maxLength={60}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            setTyped(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKey}
        />
      </div>
      {/* One height whatever is found, so the dialog does not change size as
          the user types (ADR 0142). */}
      <div className="help-results">
        <ul id={listId} role="listbox" aria-label={t('help.features2')} className="help-list">
          {typed.trim()
            ? rows.map((f, i) => option(f, i))
            : GROUPS.map((g) => {
                const items = rows.filter((f) => f.group === g)
                // Rows are in group order: a group's first is its place in them.
                const start = rows.indexOf(items[0])
                return (
                  <li key={g} role="presentation" className="help-group">
                    <h3 aria-hidden="true">{t(`help.groups.${g}`)}</h3>
                    <ul role="group" aria-label={t(`help.groups.${g}`)}>
                      {items.map((f, i) => option(f, start + i))}
                    </ul>
                  </li>
                )
              })}
        </ul>
        {rows.length === 0 && (
          <p className="muted help-none" role="status">
            {t('help.nothingFound', { typed: typed.trim() })}
          </p>
        )}
      </div>
      <p className="help-hint muted" aria-hidden="true">
        <kbd>↑</kbd> <kbd>↓</kbd> {t('help.move')} · <kbd>Enter</kbd> {t('help.openIt')} ·{' '}
        <kbd>Esc</kbd> {t('help.close')}
      </p>
    </Dialog>
  )
}
