// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef } from 'react'
import { useListKeys } from '../ui/listKeys'
import { useScrollEdges } from '../ui/scrollEdges'
import { Skeleton } from '../ui/Skeleton'
import { EmptyState } from '../ui/EmptyState'
import { Link } from '../components/Link'
import { useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { Icon } from '../ui/Icon'
import { ConversationRow } from './ConversationRow'
import { RowName } from './RowName'
import { SwitcherButton } from '../switcher/SwitcherButton'

/** Home's channel column: friends and direct messages (ADR 0016). */
export function HomeSidebar({ path, currentUserId }: { path: string; currentUserId: string }) {
  const { t } = useTranslation()
  const conversations = useConversations()
  const requests = useFriendRequests()
  const sideList = useRef<HTMLElement>(null)
  useScrollEdges(sideList)
  useListKeys(sideList)
  return (
    <>
      <div className="side-header switcher-header">
        <SwitcherButton />
      </div>
      <nav ref={sideList} className="side-list" aria-label={t('layout.home')} data-region="side">
        <Link to="/" className="side-item" aria-current={path === '/' ? 'page' : undefined}>
          <Icon name="home" />
          <span className="name">{t('layout.catchUp')}</span>
        </Link>
        <Link
          to="/friends"
          className={requests > 0 ? 'side-item unread' : 'side-item'}
          aria-current={path === '/friends' ? 'page' : undefined}
        >
          <Icon name="people" />
          <RowName
            name={t('layout.friends')}
            label={
              requests > 0 ? t('layout.friendsRequests', { count: requests }) : t('layout.friends')
            }
          />
          {requests > 0 && (
            <span className="unread-count" aria-hidden="true">
              {requests > 99 ? '99+' : requests}
            </span>
          )}
        </Link>
        <p className="section-title">
          {t('layout.directMessages')}
          <Link
            to="/messages"
            className="link-button"
            aria-label={t('layout.newGroup')}
            title={t('layout.newGroup')}
          >
            <Icon name="plus" />
          </Link>
        </p>
        {conversations === undefined ? (
          <Skeleton
            kind="people"
            rows={4}
            className="side-skeleton"
            label={t('layout.loadingConversations')}
          />
        ) : conversations.length === 0 ? (
          <EmptyState className="small side-empty">
            <p className="muted">{t('layout.noConversationsYetMessageA')}</p>
          </EmptyState>
        ) : (
          conversations.map((c) => (
            <ConversationRow
              key={c.id}
              conversation={c}
              path={path}
              currentUserId={currentUserId}
            />
          ))
        )}
      </nav>
    </>
  )
}
