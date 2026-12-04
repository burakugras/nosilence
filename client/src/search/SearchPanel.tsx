// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/Illustration'
import { useEffect, useState } from 'react'
import { ApiError } from '../api/http'
import { when } from '../communities/when'
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { closeSearch } from './searchStore'
import type { Hit, SearchSource } from './sources'
import { highlight, searchTerms } from './terms'
import { plainText } from '../communities/format'

type Result = { run: number; hits: Hit[]; hasMore: boolean } | { run: number; error: string }

/**
 * Search results (ADR 0025), in the members column's place: newest first,
 * the found words marked; a click opens the message in its channel or
 * conversation. `run` changes with every search.
 */
export function SearchPanel({
  source,
  query,
  run,
  tip,
}: {
  source: SearchSource
  query: string
  run: number
  /** What the query may contain here. */
  tip: string
}) {
  const [result, setResult] = useState<Result>()
  const [loadingMore, setLoadingMore] = useState(false)
  const terms = searchTerms(query)

  useEffect(() => {
    let active = true
    source(query)
      .then((page) => active && setResult({ run, ...page }))
      .catch((e) => active && setResult({ run, error: message(e) }))
    return () => {
      active = false
    }
  }, [source, query, run])

  const current = result?.run === run ? result : undefined
  const hits = current && 'hits' in current ? current.hits : undefined

  async function more() {
    if (!hits?.length) return
    setLoadingMore(true)
    try {
      const page = await source(query, hits[hits.length - 1].id)
      setResult((r) =>
        r && 'hits' in r && r.run === run
          ? { run, hits: [...r.hits, ...page.hits], hasMore: page.hasMore }
          : r,
      )
    } catch (e) {
      setResult({ run, error: message(e) })
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <aside className="search-panel" aria-label="Search results">
      <header className="search-panel-header">
        <h2 role="status">
          {!current
            ? 'Searching…'
            : 'error' in current
              ? 'Search failed'
              : count(current.hits.length, current.hasMore)}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close search"
          title="Close (Escape in the search field)"
          onClick={closeSearch}
        >
          <Icon name="close" />
        </button>
      </header>
      {current && 'error' in current && <p className="search-note">{current.error}</p>}
      {hits?.length === 0 && (
        <EmptyState scene="search" className="small">
          <p className="search-note">
            No messages found for “{query}”.
            <br />
            <span className="muted">{tip}</span>
          </p>
        </EmptyState>
      )}
      {hits && hits.length > 0 && (
        <ol className="search-hits">
          {hits.map((h) => {
            const name = h.author?.display_name ?? 'Deleted user'
            return (
              <li key={h.id}>
                <button type="button" className="search-hit" onClick={() => navigate(h.href)}>
                  <span className="search-hit-place">{h.place}</span>
                  <span className="search-hit-head">
                    <Avatar
                      id={h.author?.id ?? 'deleted'}
                      name={name}
                      size="small"
                      avatar={h.author?.avatar}
                    />
                    <strong>{name}</strong>
                    <time dateTime={h.inserted_at}>{when(h.inserted_at)}</time>
                  </span>
                  <span className="search-hit-text">
                    {highlight(plainText(h.text), terms).map((piece, i) =>
                      piece.mark ? <mark key={i}>{piece.text}</mark> : piece.text,
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {current && 'hits' in current && current.hasMore && (
        <button
          type="button"
          className="secondary search-more"
          disabled={loadingMore}
          onClick={() => void more()}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </aside>
  )
}

const count = (n: number, more: boolean) =>
  more ? `${n}+ results` : n === 1 ? '1 result' : `${n} results`

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Could not search.')
