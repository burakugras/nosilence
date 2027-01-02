// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Skeleton } from '../ui/Skeleton'
import {
  conversationLevel,
  levelIcon,
  levelNote,
  settingOf,
  useLevels,
} from '../notifications/levels'
import { NotificationMenu } from '../notifications/NotificationMenu'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  addMembers,
  asMessage,
  removeMember,
  renameGroup,
  type ConversationMessage,
  type ConversationSummary,
} from '../api/conversations'
import { ApiError } from '../api/http'
import { onKeysCame, refreshKeyring } from '../keys/groupKeys'
import { conversationMessages, openMessage } from '../keys/sealedMessages'
import { listFriends, type Person } from '../api/social'
import type { ShownPerson } from '../communities/messageHistory'
import { TextChannel } from '../communities/TextChannel'
import { CallButton, ConversationCallScene } from './ConversationCallScene'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { sendConversationTyping } from '../gateway/phoenixGateway'
import type { LiveEvent } from '../gateway/types'
import { useUserEvents } from '../gateway/userLive'
import { SearchBox } from '../search/SearchBox'
import { InboxButton } from '../inbox/InboxButton'
import type { MessageSource } from '../forward/origin'

// Where a conversation's messages are (ADR 0043): not named when forwarded.
const DIRECT: MessageSource = { kind: 'conversation', group: false }
const GROUP: MessageSource = { kind: 'conversation', group: true }
import { navigate } from '../router'
import { Avatar } from '../ui/Avatar'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import type { PollEvent } from '../communities/polls'
import { conversationTitle, refreshSoon, useConversations } from './conversationsStore'
import { ConversationStart } from './ConversationStart'
import { PersonCard, type CardPerson } from './PersonCard'
import { confirmAction } from '../ui/confirm'

const MAX_GROUP = 10

/** One direct or group conversation (ADR 0015), in the same chat view as text channels. */
export function ConversationPage({
  id,
  currentUserId,
  menuButton,
  focusId,
}: {
  id: string
  currentUserId: string
  /** Narrow windows: opens the channel column. */
  menuButton?: ReactNode
  /** A message to open (a search result, ADR 0025). */
  focusId?: string | null
}) {
  const { t } = useTranslation()
  const conversations = useConversations()
  const conversation = conversations?.find((c) => c.id === id)
  const [generation, setGeneration] = useState(0)
  // A person's card (ADR 0069), opened from a message.
  const [card, setCard] = useState<{ person: CardPerson; anchor: HTMLElement } | null>(null)
  const handlers = useRef(new Set<(event: LiveEvent) => void>())

  // Opening a sealed message may wait for its key: events keep their order.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const place = useMemo(() => ({ kind: 'conversation' as const, id }), [id])

  // The user's topic, as the chat view's live events.
  useUserEvents((event, payload) => {
    if (event === 'joined') return setGeneration((g) => g + 1)
    if (event === 'person_changed') {
      const person = payload as ShownPerson
      return handlers.current.forEach((h) => h({ type: 'person_changed', ...person }))
    }
    if (event === 'account_deleted') {
      const gone = payload as { user_id: string; messages_deleted: boolean }
      return handlers.current.forEach((h) => h({ type: 'account_deleted', ...gone }))
    }
    const m = payload as ConversationMessage & { id: string }
    if (m?.conversation_id !== id) return
    // Keys given to this user (ADR 0031) open locked messages: the view
    // reloads once they are in (keys/conversationKeys.ts loads them).
    if (event.startsWith('conversation_key')) {
      if (
        event === 'conversation_keys_shared' &&
        (payload as { user_id?: string }).user_id === currentUserId
      )
        void refreshKeyring(place)
          .then(() => setGeneration((g) => g + 1))
          .catch(() => undefined)
      return
    }
    const reaction = payload as {
      message_id: string
      emoji: string
      user_id: string
      added: boolean
    }
    const live: LiveEvent | undefined =
      event === 'dm_created'
        ? { type: 'message_created', message: asMessage(m) }
        : event === 'dm_updated'
          ? { type: 'message_updated', message: asMessage(m) }
          : event === 'dm_deleted'
            ? { type: 'message_deleted', id: m.id, channel_id: id }
            : event === 'dm_reaction_changed'
              ? { type: 'reaction_changed', ...reaction, channel_id: id }
              : event === 'dm_poll_changed'
                ? { type: 'poll_changed', ...(payload as PollEvent), channel_id: id }
                : undefined
    if (!live) return
    queue.current = queue.current
      .then(async () =>
        live.type === 'message_created' || live.type === 'message_updated'
          ? { ...live, message: await openMessage(place, live.message) }
          : live,
      )
      .then(
        (e) => handlers.current.forEach((h) => h(e)),
        () => undefined,
      )
  })

  // Keys that could not be had at first open what was locked (ADR 0216).
  useEffect(
    () =>
      onKeysCame((p) => {
        if (p.kind === 'conversation' && p.id === id) setGeneration((g) => g + 1)
      }),
    [id],
  )

  const subscribe = useCallback((handler: (event: LiveEvent) => void) => {
    handlers.current.add(handler)
    return () => {
      handlers.current.delete(handler)
    }
  }, [])
  const live = useMemo(() => ({ generation, subscribe }), [generation, subscribe])

  // Sealed and opened on the device (ADR 0031); reading lowers the unread badge.
  const api = useMemo(() => {
    const sealed = conversationMessages(id)
    return {
      ...sealed,
      markRead: async (conversationId: string, messageId: string) => {
        await sealed.markRead(conversationId, messageId)
        refreshSoon()
      },
    }
  }, [id])

  if (conversations === undefined) return <Skeleton kind="messages" />
  if (!conversation) {
    return (
      <div className="empty">
        <EmptyState>
          <h2>{t('social.conversationNotFound')}</h2>
          <Link to="/">{t('layout.backHome')}</Link>
        </EmptyState>
      </div>
    )
  }

  const title = conversationTitle(conversation, currentUserId)
  const other = conversation.members.find((m) => m.id !== currentUserId)
  return (
    <>
      <TextChannel
        key={id}
        channel={{ id, name: title }}
        api={api}
        source={conversation.kind === 'group' ? GROUP : DIRECT}
        title={title}
        composerLabel={t('communities.messageConversation', { name: title })}
        icon={
          conversation.kind === 'direct' && other ? (
            <Avatar id={other.id} name={other.display_name} size="small" avatar={other.avatar} />
          ) : (
            <Icon name="people" />
          )
        }
        subtitle={
          conversation.kind === 'direct'
            ? other?.username
              ? `@${other.username}`
              : undefined
            : // The names are the title or in the panel below: a count here (ADR 0109).
              t('social.peopleCount', { count: conversation.members.length })
        }
        headerStart={menuButton}
        headerAction={<CallButton conversation={conversation} title={title} />}
        headerEnd={
          <>
            <ConversationBell id={id} name={title} />
            <SearchBox
              scope={{ kind: 'conversations' }}
              label={t('social.searchYourConversations')}
            />
            <InboxButton />
          </>
        }
        focusId={focusId}
        intro={
          <ConversationStart
            conversation={conversation}
            title={title}
            currentUserId={currentUserId}
          />
        }
        notice={
          <>
            <ConversationCallScene
              conversation={conversation}
              title={title}
              currentUserId={currentUserId}
            />
            {conversation.kind === 'group' && (
              <GroupDetails conversation={conversation} currentUserId={currentUserId} />
            )}
          </>
        }
        currentUserId={currentUserId}
        canDeleteAny={false}
        people={conversation.members}
        canPin={conversation.can_write !== false}
        closed={conversation.can_write === false ? t('social.youCannotSendMessagesIn') : undefined}
        live={live}
        onTyping={() => sendConversationTyping(id)}
        onOpenPerson={(person, anchor) =>
          setCard((open) =>
            open?.anchor === anchor
              ? null
              : {
                  // The member's own entry has their username.
                  person: conversation.members.find((m) => m.id === person.id) ?? person,
                  anchor,
                },
          )
        }
      />
      {card && <PersonCard {...card} currentUserId={currentUserId} onClose={() => setCard(null)} />}
    </>
  )
}

/** How this conversation notifies (ADR 0018). */
function ConversationBell({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation()
  useLevels()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const level = conversationLevel(id)
  const own = settingOf('conversation', id)
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label={t('social.notificationsFor', { name }) + (own ? `, ${levelNote(own)}` : '')}
        aria-haspopup="dialog"
        title={own ? levelNote(own) : t('social.notificationsAndPinning')}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name={levelIcon(level)} />
      </button>
      {anchor && (
        <NotificationMenu
          type="conversation"
          id={id}
          name={name}
          anchor={anchor}
          side="left"
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  )
}

function GroupDetails({
  conversation,
  currentUserId,
}: {
  conversation: ConversationSummary
  currentUserId: string
}) {
  const { t } = useTranslation()
  const [friends, setFriends] = useState<Person[]>([])
  const [pick, setPick] = useState('')
  const [name, setName] = useState(conversation.name ?? '')
  const [error, setError] = useState<string>()
  const isOwner = conversation.owner_id === currentUserId
  const inGroup = new Set(conversation.members.map((m) => m.id))
  const addable = friends.filter((f) => !inGroup.has(f.id))

  useEffect(() => {
    listFriends()
      .then((l) => setFriends(l.friends))
      .catch(() => setFriends([]))
  }, [])

  async function act(action: () => Promise<unknown>) {
    setError(undefined)
    try {
      await action()
      refreshSoon()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('social.somethingWentWrongPleaseTry'))
    }
  }

  function rename(event: FormEvent) {
    event.preventDefault()
    void act(() => renameGroup(conversation.id, name))
  }

  return (
    <details className="group-details">
      <summary>{t('social.groupPeople', { count: conversation.members.length })}</summary>
      {/* The people with their pictures, then the group's tools (ADR 0109). */}
      <div className="group-panel">
        <ul className="group-members" aria-label={t('social.groupMembers')}>
          {conversation.members.map((m) => (
            <li key={m.id}>
              <Avatar id={m.id} name={m.display_name} avatar={m.avatar} size="small" />
              <span className="group-member-name">
                <strong>{m.display_name}</strong>
                {m.username && <span className="muted">@{m.username}</span>}
              </span>
              {m.id === conversation.owner_id && (
                <span className="badge">{t('social.groupOwner')}</span>
              )}
              {isOwner && m.id !== currentUserId && (
                <button
                  type="button"
                  className="secondary calm-danger"
                  aria-label={t('social.removeName', { name: m.display_name })}
                  onClick={() => void act(() => removeMember(conversation.id, m.id))}
                >
                  {t('social.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>
        <form className="group-tool" onSubmit={rename} aria-label={t('social.renameGroup')}>
          <input
            aria-label={t('social.groupName')}
            maxLength={50}
            value={name}
            placeholder={t('social.groupNameOptional')}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="secondary">
            {t('social.rename')}
          </button>
        </form>
        {conversation.members.length < MAX_GROUP && addable.length > 0 && (
          <div className="group-tool">
            <select
              aria-label={t('social.friendToAdd')}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              <option value="">{t('social.addAFriend')}</option>
              {addable.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.display_name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary"
              disabled={!pick}
              onClick={() =>
                void act(async () => {
                  await addMembers(conversation.id, [pick])
                  setPick('')
                })
              }
            >
              {t('social.add')}
            </button>
          </div>
        )}
        <div>
          <button
            type="button"
            className="secondary calm-danger"
            onClick={async () =>
              (await confirmAction(t('social.leaveThisGroup'), t('social.leaveGroup'))) &&
              void act(async () => {
                await removeMember(conversation.id, currentUserId)
                navigate('/messages')
              })
            }
          >
            {t('social.leaveGroup')}
          </button>
        </div>
        <FormMessage reserve={false} text={error} />
      </div>
    </details>
  )
}
