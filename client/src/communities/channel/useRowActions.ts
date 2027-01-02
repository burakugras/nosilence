// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/http'
import type { Message } from '../../api/messages'
import type { SavedKind } from '../../api/saved'
import { atOnce } from '../../data/atOnce'
import { toggleSaved } from '../../saved/savedStore'
import type { CardPerson } from '../../social/PersonCard'
import { confirmAction } from '../../ui/confirm'
import { copyText } from '../../ui/copyText'
import { toast } from '../../ui/toasts'
import { useCustomEmojiView } from '../customEmojiContext'
import { toTyped, toWire } from '../customEmojiText'
import { mentionsIn, type Mentionable } from '../mentions'
import { withReactions } from '../messageHistory'
import { noVotes, withMyChoice } from '../polls'
import { applyReaction } from '../reactions'
import { rememberReaction } from '../recentReactions'
import type { MessageApi } from './messageApi'
import { forwardTo, type RowActions } from './rowActions'
import type { LoadedHistory } from './useHistory'

/** The actions that open something of the channel's own, or belong to it. */
type FromChannel = Pick<
  RowActions,
  | 'reply'
  | 'openThread'
  | 'pickReaction'
  | 'remind'
  | 'showHistory'
  | 'forward'
  | 'report'
  | 'showAnyway'
  | 'jumpTo'
  | 'closeSheet'
>

/**
 * What the rows do, through one object that never changes: a row draws again
 * only when its own message or marks change, not on every key typed in the
 * composer (ADR 0061).
 */
export function useRowActions({
  api,
  currentUserId,
  savedKind,
  people,
  canMentionEveryone,
  onOpenPerson,
  list,
  update,
  pinsChanged,
  setMessage,
  editing: [editingId, setEditingId],
  fromChannel,
}: {
  api: MessageApi
  currentUserId: string
  savedKind?: SavedKind
  people: Mentionable[]
  canMentionEveryone: boolean
  onOpenPerson?: (person: CardPerson, anchor: HTMLElement) => void
  list: RefObject<HTMLOListElement | null>
  update: LoadedHistory['update']
  pinsChanged: () => void
  setMessage: (problem: string) => void
  /** The user's own message being edited, if any. */
  editing: [string | undefined, (id: string | undefined) => void]
  fromChannel: FromChannel
}): RowActions {
  const { t } = useTranslation()
  const customEmoji = useCustomEmojiView()

  async function togglePin(m: Message) {
    const pin = !m.pinned
    try {
      await api.pin(m.id, pin)
      update((ms) => ms.map((x) => (x.id === m.id ? { ...x, pinned: pin } : x)))
      pinsChanged()
      toast(pin ? t('communities.pinned') : t('communities.unpinned'))
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotChangeThePin'))
    }
  }

  /** The user's choices on a poll: shown at once, undone if the server refuses. */
  async function vote(m: Message, choices: number[]) {
    if (!m.poll) return
    try {
      // At once, so a second click builds on the first. Only the user's own
      // choice: others may vote meanwhile.
      await atOnce(`vote:${m.id}`, {
        from: m.poll_votes?.mine ?? [],
        to: choices,
        show: (mine) =>
          update((ms) =>
            ms.map((x) =>
              x.id === m.id && x.poll
                ? {
                    ...x,
                    poll_votes: withMyChoice(x.poll_votes ?? noVotes(x.poll), mine, currentUserId),
                  }
                : x,
            ),
          ),
        save: () => api.vote(m.id, choices),
      })
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotVote'))
    }
  }

  async function finishPoll(m: Message) {
    const group = m.poll?.kind === 'lfg'
    const asked = group
      ? await confirmAction(t('groups.closeThisGroup'), t('groups.close'))
      : await confirmAction(t('communities.endThisPollNowNo'), t('communities.endPoll'))
    if (!asked) return
    try {
      await api.endPoll(m.id)
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotEndThePoll'))
    }
  }

  /** Puts or takes back the user's reaction; shown at once, undone if the server refuses. */
  async function toggleReaction(m: Message, emoji: string) {
    const mine = m.reactions?.find((r) => r.emoji === emoji)?.me ?? false
    const show = (added: boolean) =>
      update((ms) =>
        ms.map((x) =>
          x.id === m.id
            ? { ...x, reactions: applyReaction(x.reactions ?? [], { emoji, added, mine: true }) }
            : x,
        ),
      )
    // Added: it leads the quick reactions next time (ADR 0119).
    if (!mine) rememberReaction(emoji)
    try {
      await atOnce(`react:${m.id}:${emoji}`, {
        from: mine,
        to: !mine,
        show,
        save: () => api.react(m.id, emoji, !mine),
      })
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotSaveTheReaction'))
    }
  }

  async function remove(m: Message) {
    if (!(await confirmAction(t('communities.deleteThisMessage'), t('ui.deleteIt')))) return
    try {
      await api.remove(m.id)
      update((ms) => ms.filter((c) => c.id !== m.id))
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.couldNotDeleteTheMessage'))
    }
  }

  const latest = useRef<RowActions>(null!)
  // While drawing, not after: a group post asks `personOf` as it is drawn.
  // eslint-disable-next-line react/refs
  latest.current = {
    ...fromChannel,
    togglePin: (m) => void togglePin(m),
    toggleSaved: (m, save) => {
      if (!savedKind) return
      void toggleSaved(savedKind, m.id, save).then(
        () => toast(save ? t('communities.saved') : t('communities.removedFromSaved')),
        (e) => setMessage(e instanceof ApiError ? e.message : t('communities.couldNotSaveIt')),
      )
    },
    startEdit: setEditingId,
    openPerson: (person, anchor) => onOpenPerson?.(person, anchor),
    openMention: (username, anchor) => {
      const p = people.find((x) => x.username?.toLowerCase() === username.toLowerCase())
      if (p) onOpenPerson?.(p, anchor)
    },
    remove: (m) => void remove(m),
    saveEdit: (id, value) =>
      api.edit(id, toWire(value, customEmoji.list), mentionsIn(value, people, canMentionEveryone)),
    editDone: (edited) => {
      if (edited) update((ms) => ms.map((x) => (x.id === edited.id ? withReactions(edited, x) : x)))
      const id = editingId
      setEditingId(undefined)
      // The edit box goes away: the focus goes back to its message, not the page.
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body || !id) return
        list.current?.querySelector<HTMLElement>(`li[data-message-id="${id}"]`)?.focus()
      })
    },
    copy: async (m) => {
      if (await copyText(toTyped(m.text))) toast(t('phone.copied'))
    },
    vote: (m, choices) => void vote(m, choices),
    finishPoll: (m) => void finishPoll(m),
    pollVoters: (id, option) => api.pollVoters(id, option),
    personOf: (id) => {
      const p = people.find((x) => x.id === id)
      return (
        p && {
          id,
          display_name: p.display_name,
          avatar: 'avatar' in p ? (p.avatar as number | null) : null,
        }
      )
    },
    reactors: (id, emoji) => api.reactors(id, emoji),
    toggleReaction: (m, emoji) => void toggleReaction(m, emoji),
  }
  // eslint-disable-next-line react/refs -- read only when an action is called
  const [rowActions] = useState(() => forwardTo(latest))
  return rowActions
}
