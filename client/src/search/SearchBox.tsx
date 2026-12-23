// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../ui/Icon'
import { closeSearch, openSearch, sameScope, useSearch, type SearchScope } from './searchStore'

/**
 * The search field in a page's header (ADR 0025). Enter searches; Escape
 * empties it and closes the results. Empty and focused, it offers its filters
 * (ADR 0116): a click or Enter writes one into the field.
 */
export function SearchBox({ scope, label }: { scope: SearchScope; label: string }) {
  const { t } = useTranslation()
  const open = useSearch()
  // A new channel's header shows the words still being searched.
  const [text, setText] = useState(() => (open && sameScope(open.scope, scope) ? open.query : ''))
  const [focused, setFocused] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const hintsId = useId()

  // `in:` only where there are channels.
  const filters = [
    { text: 'from:@', label: t('search.filterFrom') },
    ...(scope.kind === 'community' ? [{ text: 'in:#', label: t('search.filterIn') }] : []),
  ]
  const showHints = focused && text === ''

  const hintButtons = () =>
    Array.from(form.current?.querySelectorAll<HTMLButtonElement>('.search-hint') ?? [])

  function pickFilter(filter: string) {
    setText(filter)
    input.current?.focus()
  }

  function onHintKey(e: KeyboardEvent<HTMLButtonElement>) {
    const buttons = hintButtons()
    const at = buttons.indexOf(e.currentTarget)
    if (e.key === 'ArrowDown') buttons[Math.min(at + 1, buttons.length - 1)]?.focus()
    else if (e.key === 'ArrowUp') (at > 0 ? buttons[at - 1] : input.current)?.focus()
    else if (e.key === 'Escape') input.current?.focus()
    else return
    e.preventDefault()
  }

  return (
    <form
      ref={form}
      role="search"
      className="search-box"
      onSubmit={(e) => {
        e.preventDefault()
        const query = text.trim()
        if (query) openSearch(scope, query)
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
    >
      <Icon name="search" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={t('search.search')}
        value={text}
        maxLength={200}
        title={t('search.wordsFromUsernameInChannel')}
        aria-describedby={showHints ? hintsId : undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && showHints) {
            e.preventDefault()
            hintButtons()[0]?.focus()
            return
          }
          if (e.key !== 'Escape') return
          setText('')
          closeSearch()
        }}
      />
      {showHints && (
        <div id={hintsId} className="search-hints" role="group" aria-label={t('search.filters')}>
          <p className="search-hints-title">{t('search.filtersTitle')}</p>
          {filters.map((f) => (
            <button
              key={f.text}
              type="button"
              className="search-hint"
              // Keeps the field focused, so the hints stay until the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickFilter(f.text)}
              onKeyDown={onHintKey}
            >
              <code>{f.text}</code>
              <span>{f.label}</span>
            </button>
          ))}
        </div>
      )}
    </form>
  )
}
