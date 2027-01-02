// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { EmptyState } from '../ui/EmptyState'
import { LoadFailed } from '../ui/LoadFailed'
import { Skeleton } from '../ui/Skeleton'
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

type Result =
  | { run: number; hits: Hit[]; next: string | null }
  | { run: number; error: string; unheard: boolean }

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
  const { t } = useTranslation()
  const [result, setResult] = useState<Result>()
  const [loadingMore, setLoadingMore] = useState(false)
  const [tries, setTries] = useState(0)
  // The result last opened, marked while these results show (ADR 0116).
  const [opened, setOpened] = useState<{ run: number; id: string }>()
  const terms = searchTerms(query)

  useEffect(() => {
    let active = true
    source(query)
      .then((page) => active && setResult({ run, ...page }))
      .catch((e) => active && setResult({ run, ...problem(e) }))
    return () => {
      active = false
    }
  }, [source, query, run, tries])

  const current = result?.run === run ? result : undefined
  const hits = current && 'hits' in current ? current.hits : undefined

  async function more() {
    if (!current || !('hits' in current) || !current.next) return
    setLoadingMore(true)
    try {
      const page = await source(query, current.next)
      setResult((r) =>
        r && 'hits' in r && r.run === run
          ? { run, hits: [...r.hits, ...page.hits], next: page.next }
          : r,
      )
    } catch (e) {
      setResult({ run, ...problem(e) })
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <aside className="search-panel" aria-label={t('search.searchResults')}>
      <header className="search-panel-header">
        <h2 role="status">
          {!current
            ? t('search.searching')
            : 'error' in current
              ? t('search.searchFailed')
              : count(current.hits.length, !!current.next && current.hits.length > 0)}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t('search.closeSearch')}
          title={t('search.closeEscapeInTheSearch')}
          onClick={closeSearch}
        >
          <Icon name="close" />
        </button>
      </header>
      {/* The shape of the results while they come (ADR 0116); the heading
          already says "Searching…" to screen readers. */}
      {!current && (
        <div aria-hidden="true">
          <Skeleton kind="cards" rows={4} className="search-skeleton" />
        </div>
      )}
      {current &&
        'error' in current &&
        (current.unheard ? (
          <LoadFailed again={() => setTries((n) => n + 1)} className="small" />
        ) : (
          <p className="search-note">{current.error}</p>
        ))}
      {current && 'hits' in current && !current.hits.length && !current.next && (
        <EmptyState className="small">
          <p className="search-note">
            {t('search.noMessagesFoundFor', { query })}
            <br />
            <span className="muted">{tip}</span>
          </p>
        </EmptyState>
      )}
      {hits && hits.length > 0 && (
        <ol className="search-hits">
          {hits.map((h) => {
            const name = h.author?.display_name ?? t('search.deletedUser')
            const isOpen = opened?.run === run && opened.id === h.id
            return (
              <li key={h.id}>
                <button
                  type="button"
                  className={isOpen ? 'search-hit open' : 'search-hit'}
                  aria-current={isOpen ? 'true' : undefined}
                  onClick={() => {
                    setOpened({ run, id: h.id })
                    navigate(h.href)
                  }}
                >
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
      {current && 'hits' in current && current.next && (
        <button
          type="button"
          className="secondary search-more"
          disabled={loadingMore}
          onClick={() => void more()}
        >
          {loadingMore ? t('search.loading') : t('search.loadMore')}
        </button>
      )}
    </aside>
  )
}

const count = (n: number, more: boolean) =>
  more ? t('search.resultsMore', { count: n }) : t('search.results', { count: n })

// A refused query (422) names a field ("invalid q"), not words for people.
const message = (e: unknown) =>
  e instanceof ApiError && e.status !== 422 ? e.message : t('search.couldNotSearch')

/** What to say; nothing heard from the server is tried again, a refusal is not. */
const problem = (e: unknown) => ({
  error: message(e),
  unheard: e instanceof ApiError && (e.status === 0 || e.status >= 500),
})
