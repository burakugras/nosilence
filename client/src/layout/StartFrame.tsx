// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Brand } from '../ui/Brand'
import { usePhone } from '../ui/phone'
import { Skeleton } from '../ui/Skeleton'
import { readMembersHidden } from './membersHidden'
import { viewOf } from './phoneView'

/** Later than this it says what it is waiting for (ms). */
const SLOW_MS = 2000

/**
 * The app's own frame while it is starting (ADR 0188): the columns and the
 * name where they will be, with grey shapes for what is on its way. It uses
 * the layout's classes, so the widths, the theme and a narrow window follow.
 * `failed` stands in the page's place when the start did not work out.
 */
export function StartFrame({
  path,
  params,
  waitingFor,
  failed,
}: {
  path: string
  params: URLSearchParams
  /** What it says when it takes long. */
  waitingFor: string
  failed?: ReactNode
}) {
  const { t } = useTranslation()
  const phone = usePhone()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS)
    return () => window.clearTimeout(timer)
  }, [])

  const community = path.startsWith('/c/')
  const chat = community || path.startsWith('/messages/')
  const members = community && !readMembersHidden()
  const list = phone && viewOf(params) === 'list' && !failed
  const notice = (
    <div className="connection-notice-slot" role="status">
      {!failed &&
        (slow ? (
          <p className="connection-notice">
            <span className="connection-dot" aria-hidden="true" />
            {waitingFor}
          </p>
        ) : (
          <span className="visually-hidden">{t('ui.loading')}</span>
        ))}
    </div>
  )
  return (
    <div
      className={['app-layout start-frame', !members && 'no-members', list && 'phone-list']
        .filter(Boolean)
        .join(' ')}
      aria-busy={!failed}
    >
      <div className="sidebar" aria-hidden="true">
        <div className="community-nav">
          <div className="brand-row">
            <Brand />
          </div>
          <div className="start-shapes">
            <Rows widths={[45, 60, 52]} square />
          </div>
        </div>
        {community ? (
          <div className="side-header">
            <span className="start-shapes start-title">
              <span className="skeleton-bar" />
            </span>
          </div>
        ) : (
          <div className="side-header switcher-header">
            <span className="switcher-button" />
          </div>
        )}
        <div className="side-list start-shapes">
          <Rows widths={[40, 34, 62, 48, 56]} />
        </div>
        {!phone && (
          <div className="user-panel start-shapes">
            <Rows widths={[50]} />
          </div>
        )}
      </div>
      <main className="main">
        {!list && notice}
        <div className="main-header" aria-hidden="true">
          <span className="start-shapes start-title">
            <span className="skeleton-bar" />
          </span>
        </div>
        {failed ? (
          <div className="main-scroll">
            <section className="page">{failed}</section>
          </div>
        ) : (
          <div className="start-page" aria-hidden="true">
            {chat ? (
              <Skeleton kind="messages" />
            ) : (
              <>
                <div className="start-greeting start-shapes">
                  <span className="skeleton-bar" />
                  <span className="skeleton-bar" />
                </div>
                <Skeleton kind="cards" />
              </>
            )}
          </div>
        )}
      </main>
      {/* A phone's list does not show the main part. */}
      {list && notice}
      {members && <div className="members" aria-hidden="true" />}
      {phone && <div className="phone-dock start-dock" aria-hidden="true" />}
    </div>
  )
}

/** Rows of a list: a mark and a name each. */
function Rows({ widths, square = false }: { widths: number[]; square?: boolean }) {
  return widths.map((width, i) => (
    <span key={i} className={square ? 'start-row square' : 'start-row'}>
      <span className="skeleton-dot" />
      <span className="skeleton-bar" style={{ width: `${width}%` }} />
    </span>
  ))
}
