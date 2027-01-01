// SPDX-License-Identifier: AGPL-3.0-only
import type { Message, Reactors } from '../../api/messages'
import type { CardPerson } from '../../social/PersonCard'
import type { GroupPerson } from '../GroupView'

/** What a message row can do; see `useRowActions`. */
export type RowActions = {
  reply: (m: Message) => void
  openThread: (m: Message) => void
  togglePin: (m: Message) => void
  pickReaction: (id: string, anchor: HTMLElement) => void
  /** Opens "Remind me" on a message (ADR 0120). */
  remind: (id: string, anchor: HTMLElement) => void
  /** Opens a message's edit history (ADR 0122). */
  showHistory: (id: string, anchor: HTMLElement) => void
  toggleSaved: (m: Message, save: boolean) => void
  forward: (m: Message) => void
  startEdit: (id: string) => void
  report: (m: Message) => void
  openPerson: (person: CardPerson, anchor: HTMLElement) => void
  openMention: (username: string, anchor: HTMLElement) => void
  remove: (m: Message) => void
  showAnyway: (id: string) => void
  saveEdit: (id: string, text: string) => Promise<Message>
  editDone: (edited?: Message) => void
  jumpTo: (id: string) => void
  copy: (m: Message) => void
  closeSheet: () => void
  vote: (m: Message, choices: number[]) => void
  finishPoll: (m: Message) => void
  pollVoters: (id: string, option: number) => Promise<Reactors>
  /** A person of this place, for a group post's places (ADR 0118). */
  personOf: (id: string) => GroupPerson | undefined
  reactors: (id: string, emoji: string) => Promise<Reactors>
  toggleReaction: (m: Message, emoji: string) => void
}

/** An object whose functions always call the newest ones in `ref`. */
export function forwardTo(ref: { current: RowActions }): RowActions {
  return new Proxy({} as RowActions, {
    get:
      (_, key: keyof RowActions) =>
      (...args: unknown[]) =>
        (ref.current[key] as (...a: unknown[]) => unknown)(...args),
  })
}

export type RowProps = {
  m: Message
  grouped: boolean
  mentionsMe: boolean
  firstUnseen: boolean
  /** Came while the channel was open (ADR 0068). */
  arrived: boolean
  unseen: boolean
  threadRoot: boolean
  threadOpen: boolean
  saved: boolean
  /** When the user is to be reminded of it (ADR 0120). */
  reminder?: string
  editing: boolean
  isHidden: boolean
  /** Only to draw again when the day changes ("Today", "Yesterday"). */
  today: string
  currentUserId: string
  usernames: ReadonlyMap<string, { username: string; display_name: string }>
  wordFilter?: (text: string) => string | null
  /** Its actions are open as a list from the bottom (a held finger, ADR 0164). */
  sheet: boolean
  canPin: boolean
  /** Whether the user may write here now: an edit is writing too (ADR 0212). */
  canEdit: boolean
  canDeleteAny: boolean
  /** The author, or someone who may delete anyone's: the edit history (ADR 0122). */
  canSeeHistory: boolean
  canSave: boolean
  canForward: boolean
  canReport: boolean
  canOpenPerson: boolean
  hasThreads: boolean
  closed?: boolean
  actions: RowActions
}
