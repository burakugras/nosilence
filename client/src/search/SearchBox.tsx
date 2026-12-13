// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { closeSearch, openSearch, sameScope, useSearch, type SearchScope } from './searchStore'

/**
 * The search field in a page's header (ADR 0025). Enter searches; Escape
 * empties it and closes the results.
 */
export function SearchBox({ scope, label }: { scope: SearchScope; label: string }) {
  const { t } = useTranslation()
  const open = useSearch()
  // A new channel's header shows the words still being searched.
  const [text, setText] = useState(() => (open && sameScope(open.scope, scope) ? open.query : ''))

  return (
    <form
      role="search"
      className="search-box"
      onSubmit={(e) => {
        e.preventDefault()
        const query = text.trim()
        if (query) openSearch(scope, query)
      }}
    >
      <Icon name="search" />
      <input
        type="search"
        aria-label={label}
        placeholder={t('search.search')}
        value={text}
        maxLength={200}
        title={t('search.wordsFromUsernameInChannel')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          setText('')
          closeSearch()
        }}
      />
    </form>
  )
}
