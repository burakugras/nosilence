// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { CardPerson } from '../social/PersonCard'
import { useEffect, useState, type ReactNode } from 'react'
import { followThread, type Message } from '../api/messages'
import { ApiError } from '../api/http'
import type { CommunityLive } from '../gateway/useCommunityLive'
import { threadApi } from '../keys/sealedMessages'
import { usePhone } from '../ui/phone'
import { Icon } from '../ui/Icon'
import type { Mentionable } from './mentions'
import { TextChannel } from './TextChannel'
import { ColumnHandle } from '../layout/ColumnHandle'
import type { MessageSource } from '../forward/origin'
import { threadTitle } from './threads'

/**
 * A thread open next to its channel (ADR 0040, Burak's choice): its first
 * message, then its replies, with a composer of its own. Narrow windows show
 * it over the channel.
 */
export function ThreadPanel({
  communityId,
  channel,
  source,
  rootId,
  first,
  focusId,
  currentUserId,
  canDeleteAny,
  live,
  people,
  canMentionEveryone,
  closed,
  readOnly,
  onClose,
  onFollowChange,
  onReport,
  onOpenPerson,
  slowMode,
  wordFilter,
}: {
  communityId: string
  channel: { id: string; name: string }
  /** Where its messages are, to save and forward them (ADR 0043). */
  source?: MessageSource
  rootId: string
  /** The first message as the channel shows it, until the thread's own arrives. */
  first?: Message
  focusId?: string
  currentUserId: string
  canDeleteAny: boolean
  live: Pick<CommunityLive, 'generation' | 'subscribe'>
  people: Mentionable[]
  canMentionEveryone: boolean
  closed?: ReactNode
  /** Only moderators write in the channel (ADR 0131). */
  readOnly?: ReactNode
  onClose: () => void
  onFollowChange: (following: boolean) => void
  onReport?: (m: Message) => void
  onOpenPerson?: (person: CardPerson, anchor: HTMLElement) => void
  slowMode?: number
  wordFilter?: (text: string) => string | null
}) {
  const { t } = useTranslation()
  const phone = usePhone()
  const [root, setRoot] = useState<Message | undefined>(first)
  const [error, setError] = useState<string>()
  const [followChange, setFollowChange] = useState<{ id: string; following: boolean }>()
  const shown = root ?? first
  const title = shown ? threadTitle(shown) : t('communities.thread')
  const following = shown?.thread?.following ?? false
  const { subscribe } = live

  // Its first message deleted for good (its last reply went): nothing to show.
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'message_deleted' && event.id === rootId) onClose()
      }),
    [subscribe, rootId, onClose],
  )

  async function toggleFollow() {
    try {
      await followThread(channel.id, rootId, !following)
      setFollowChange({ id: rootId, following: !following })
      onFollowChange(!following)
      setError(undefined)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('communities.couldNotChangeFollowing'))
    }
  }

  return (
    <aside className="thread-panel" aria-label={t('communities.thread2', { title })}>
      <TextChannel
        key={rootId}
        channel={channel}
        api={threadApi(communityId, channel.id, rootId)}
        thread={rootId}
        source={source}
        onReport={onReport}
        onOpenPerson={onOpenPerson}
        slowMode={slowMode}
        wordFilter={wordFilter}
        onRoot={setRoot}
        followChange={followChange}
        headerStart={
          phone && (
            <button
              type="button"
              className="icon-button phone-back"
              aria-label={t('phone.back')}
              onClick={onClose}
            >
              <Icon name="back" />
            </button>
          )
        }
        title={title}
        composerLabel={t('communities.messageThisThread')}
        icon={<Icon name="thread" />}
        notice={
          error && (
            <p className="form-message" role="alert">
              {error}
            </p>
          )
        }
        headerEnd={
          <>
            {shown?.thread && (
              <button
                type="button"
                className="secondary thread-follow"
                aria-pressed={following}
                onClick={() => void toggleFollow()}
              >
                {following ? t('communities.following') : t('communities.follow')}
              </button>
            )}
            {!phone && (
              <button
                type="button"
                className="icon-button"
                aria-label={t('communities.closeTheThread')}
                title={t('communities.close2')}
                onClick={onClose}
              >
                <Icon name="close" />
              </button>
            )}
          </>
        }
        focusId={focusId}
        currentUserId={currentUserId}
        canDeleteAny={canDeleteAny}
        live={live}
        people={people}
        canMentionEveryone={canMentionEveryone}
        closed={closed}
        readOnly={readOnly}
      />
      <ColumnHandle column="thread" label={t('layout.threadWidth')} />
    </aside>
  )
}
