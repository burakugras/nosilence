// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { Forwarded } from '../api/messages'
import { useCommunityList } from '../communities/communityList'
import { when } from '../communities/when'
import { navigate } from '../router'
import { useConversations } from '../social/conversationsStore'
import { Icon } from '../ui/Icon'

/** Above a forwarded message's content (ADR 0043). */
export function ForwardedMark() {
  const { t } = useTranslation()
  return (
    <span className="forwarded-mark">
      <Icon name="forward" /> {t('forward.forwarded')}
    </span>
  )
}

/**
 * Below it: where and when it was first written. A link there for readers
 * who are in that community or conversation; a name only for the others.
 */
export function ForwardedFrom({ forwarded }: { forwarded: Forwarded }) {
  const { t } = useTranslation()
  const communities = useCommunityList()
  const conversations = useConversations()
  const there =
    !!forwarded.href &&
    (forwarded.community
      ? !!communities?.some((c) => c.id === forwarded.community)
      : !!forwarded.conversation && !!conversations?.some((c) => c.id === forwarded.conversation))
  const text = t('forward.from', { from: forwarded.from, value: when(forwarded.at) })
  return there ? (
    <button
      type="button"
      className="link-button forwarded-from"
      onClick={() => navigate(forwarded.href!)}
    >
      {text}
    </button>
  ) : (
    <span className="forwarded-from muted">{text}</span>
  )
}
