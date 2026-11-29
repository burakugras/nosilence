// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { closeSearch, openSearch, sameScope, useSearch, type SearchScope } from './searchStore'

/**
 * The search field in a page's header (ADR 0025). Enter searches; Escape
 * empties it and closes the results.
 */
export function SearchBox({ scope, label }: { scope: SearchScope; label: string }) {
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
        placeholder="Search"
        value={text}
        maxLength={200}
        title="Words, from:@username, in:#channel"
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
