// SPDX-License-Identifier: AGPL-3.0-only
import {
  useContext,
  useLayoutEffect,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { Message } from '../../api/messages'
import { isVoice } from '../../attachments/files'
import { paceLabel } from '../../automod/slowMode'
import { formatWait } from '../../components/useCountdown'
import type { MessageSource } from '../../forward/origin'
import { GifPicker } from '../../gifs/GifPicker'
import { measureComposer } from '../../layout/composerRoom'
import { LinkCard } from '../../links/LinkCard'
import { ReminderChoices } from '../../reminders/ReminderChoices'
import { ScheduledBar } from '../../scheduled/ScheduledBar'
import { useScheduled } from '../../scheduled/scheduledStore'
import { openCommunitySettings } from '../../settings/settingsDialog'
import { typingSignal, typingText, useTyping } from '../../typing/typingStore'
import { mayShowTyping } from '../../typing/typingSetting'
import { EmojiPicker } from '../../ui/EmojiPicker'
import { Icon } from '../../ui/Icon'
import { isTouch, usePhone } from '../../ui/phone'
import { Popover } from '../../ui/Popover'
import { MAX_MESSAGE } from '../../validation'
import { VoiceRecorder } from '../../voiceMessages/VoiceRecorder'
import { CommunityContext } from '../communityContext'
import { useCustomEmojiView } from '../customEmojiContext'
import { customReactionId, toTyped } from '../customEmojiText'
import type { useDraft } from '../drafts'
import { formatShortcut } from '../format'
import { GroupDialog } from '../GroupDialog'
import type { Mentionable } from '../mentions'
import { PendingFiles } from '../PendingFiles'
import { PollDialog } from '../PollDialog'
import { useStickerView } from '../stickerContext'
import type { Sticker } from '../stickers'
import { AddToMessage } from './AddToMessage'
import type { MessageApi } from './messageApi'
import { previewOf } from './previewOf'
import { Suggestions } from './Suggestions'
import { useLinkDraft } from './useLinkDraft'
import { useSending } from './useSending'
import { useSuggestions } from './useSuggestions'

/**
 * The composer, and above its top right corner any problem (sending too
 * fast, a refused send): floating, so nothing below or around it moves.
 * The composer's border turns red while there is one (Burak's choice).
 */
export function Composer({
  api,
  channelId,
  thread,
  source,
  label,
  currentUserId,
  closed,
  draft,
  box,
  addFiles,
  people,
  canMentionEveryone,
  onTyping,
  wordFilter,
  slowMode,
  message,
  setMessage,
  showSent,
  markAllRead,
  editLast,
}: {
  api: MessageApi
  channelId: string
  thread?: string
  source?: MessageSource
  /** The box's label and placeholder. */
  label: string
  currentUserId: string
  /** Writing is not possible here: why, shown instead of the box. */
  closed?: ReactNode
  draft: ReturnType<typeof useDraft>
  box: RefObject<HTMLTextAreaElement | null>
  addFiles: (files: FileList) => void
  people: Mentionable[]
  canMentionEveryone: boolean
  onTyping?: () => void
  wordFilter?: (text: string) => string | null
  slowMode: number
  /** The channel's problem, if any: also one with loading or a reaction. */
  message?: string
  setMessage: (problem: string | undefined) => void
  showSent: (m: Message, slideIn?: boolean) => Promise<void>
  markAllRead: () => void
  /** Starts editing the user's last message; false if there is none. */
  editLast: () => boolean
}) {
  const { t } = useTranslation()
  const phone = usePhone()
  const { text, setText, replyTo, setReplyTo, files, setFiles, voice, setVoice } = draft
  // The community's own emoji (ADR 0038); none in conversations.
  const customEmoji = useCustomEmojiView()
  // Stickers only where they belong: a community's channels (ADR 0065).
  const stickers = useStickerView()
  const canSticker = source?.kind === 'channel'
  // Who can add stickers gets a way there from the empty tab (ADR 0104).
  const view = useContext(CommunityContext)
  const addStickers = view?.canModerate
    ? () => {
        setGifsAt(null)
        openCommunitySettings(view.community.id, 'stickers')
      }
    : undefined
  // Making a poll (ADR 0039), or a group post (ADR 0118): in channels and
  // group chats, not in a direct conversation.
  const [makingPoll, setMakingPoll] = useState(false)
  const [makingGroup, setMakingGroup] = useState(false)
  const canGroup = source?.kind === 'channel' || (source?.kind === 'conversation' && source.group)
  // Recording a voice message in the composer's place (ADR 0046). One made and
  // not sent waits here, as the words do (ADR 0206).
  const [recordingNow, setRecording] = useState(false)
  const recording = recordingNow || !!voice
  // The composer's GIF picker (ADR 0042), next to its button.
  const [gifsAt, setGifsAt] = useState<HTMLElement | null>(null)
  // The emoji picker of the composer, and where the caret was when it opened.
  const [emojiFor, setEmojiFor] = useState<{
    anchor: HTMLElement
    start: number
    end: number
  } | null>(null)
  // Others typing here, and the user's own signal (ADR 0022).
  const typers = useTyping(thread ? `${channelId}#${thread}` : channelId).filter(
    (p) => p.id !== currentUserId,
  )
  const typingNow = typingText(typers.map((p) => p.name))
  const [signal] = useState(() => typingSignal(mayShowTyping))
  // Back to a draft: the cursor goes on from its end, not its start.
  useLayoutEffect(() => {
    const now = box.current
    now?.setSelectionRange(now.value.length, now.value.length)
  }, [box])
  // The send button's menu: schedule the message (ADR 0121).
  const [schedulingFrom, setSchedulingFrom] = useState<HTMLElement | null>(null)
  const scheduledHere = useScheduled(api.scheduling?.where, api.scheduling?.thread)
  const link = useLinkDraft(text, !!closed)
  const suggest = useSuggestions({ text, setText, box, people, currentUserId, canMentionEveryone })
  const sender = useSending({
    api,
    channelId,
    draft,
    link,
    people,
    canMentionEveryone,
    wordFilter,
    slowMode,
    setMessage,
    showSent,
    onSent: () => signal.reset(),
  })
  const { sending, uploading, waiting } = sender
  const problem = sender.waitText ?? message

  function onChange(value: string, caret: number) {
    setText(value)
    if (value.trim() && onTyping) signal.typed(onTyping)
    suggest.follow(value, caret)
  }

  /** The composer's emoji button: the emoji (or a community one's :name:) at the caret. */
  function insertEmoji(picked: string) {
    if (!emojiFor) return
    const id = customReactionId(picked)
    const found = id ? customEmoji.byId.get(id) : undefined
    const put = found ? `:${found.name}:` : picked
    const { start, end } = emojiFor
    flushSync(() => {
      setText((t) => `${t.slice(0, start)}${put}${t.slice(end)}`)
      setEmojiFor(null)
    })
    const caret = start + put.length
    box.current?.focus()
    box.current?.setSelectionRange(caret, caret)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Ctrl+B, Ctrl+I, Ctrl+U (ADR 0035).
    if (formatShortcut(event, onChange)) return
    if (suggest.onKey(event)) return
    // Escape gives up the reply; with no reply, it marks the channel read.
    if (event.key === 'Escape' && replyTo) {
      event.preventDefault()
      setReplyTo(null)
      return
    }
    if (event.key === 'Escape' && !thread) {
      event.preventDefault()
      markAllRead()
      return
    }
    // Up in an empty box edits the user's last message.
    if (event.key === 'ArrowUp' && !text && files.length === 0 && !event.shiftKey && editLast()) {
      event.preventDefault()
      return
    }
    // Enter sends; Shift+Enter starts a new line.
    // On a touch keyboard Enter is a new line and the button sends (ADR 0164).
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !isTouch()) {
      event.preventDefault()
      sender.send()
    }
  }

  return (
    <>
      {schedulingFrom && (
        <Popover
          anchor={schedulingFrom}
          side="above"
          align="end"
          label={t('scheduled.scheduleMessage')}
          className="reminder-popover schedule-popover"
          onClose={() => setSchedulingFrom(null)}
        >
          <p className="schedule-title">{t('scheduled.scheduleMessage')}</p>
          <ReminderChoices
            pickLabel={t('scheduled.sendAt')}
            setLabel={t('scheduled.schedule')}
            onSet={(when) => {
              setSchedulingFrom(null)
              void sender.scheduleDraft(when)
            }}
          />
        </Popover>
      )}
      <div className="composer-area" ref={measureComposer}>
        {/* Who else is typing: floating at the top left, so nothing moves (ADR 0022). */}
        <p className="typing-indicator" aria-live="polite">
          {typingNow && !closed && (
            <>
              <span className="typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="text">{typingNow}</span>
            </>
          )}
        </p>
        {problem && (
          <p className="composer-error" role="alert">
            {problem}
          </p>
        )}
        {/* Messages waiting to go here (ADR 0121), above what is being written. */}
        {!closed && api.scheduling && (
          <ScheduledBar items={scheduledHere} prepare={sender.prepareScheduled} typed={toTyped} />
        )}
        {files.length > 0 && !closed && (
          <PendingFiles
            files={files}
            disabled={sending}
            onRemove={(i) => setFiles((all) => all.filter((_, k) => k !== i))}
          />
        )}
        {link.draft?.card && !closed && (
          <div className="link-draft">
            {link.draft.card === 'loading' ? (
              <p className="muted link-draft-loading" role="status">
                {t('communities.makingAPreviewOfThe')}
              </p>
            ) : (
              <LinkCard link={link.draft.card} onRemove={() => link.takeOff(link.draft!.url)} />
            )}
          </div>
        )}
        {replyTo && !closed && (
          <div className="reply-bar">
            <span className="reply-bar-what">
              {t('communities.replyingTo')}{' '}
              <strong>{replyTo.author?.display_name ?? t('communities.deletedUser')}</strong>{' '}
              <span className="reply-bar-quote">
                {previewOf({ ...replyTo, voice: replyTo.attachments?.some(isVoice) })}
              </span>
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label={t('communities.cancelTheReply')}
              title={t('communities.cancelEscape')}
              onClick={() => setReplyTo(null)}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {closed ? (
          <p className="composer-closed" role="note">
            {closed}
          </p>
        ) : (
          <>
            {recording ? (
              <VoiceRecorder
                recorded={voice}
                onRecorded={setVoice}
                waiting={waiting}
                onSend={(voice) => {
                  setRecording(false)
                  setVoice(undefined)
                  sender.sendAlone({ voice })
                }}
                onClose={() => {
                  setRecording(false)
                  setVoice(undefined)
                }}
              />
            ) : (
              <form
                className={problem ? 'composer has-error' : 'composer'}
                onSubmit={sender.send}
                aria-label={t('communities.sendAMessage')}
              >
                <Suggestions of={suggest} />
                <AddToMessage
                  disabled={sending}
                  addFiles={addFiles}
                  onPoll={() => setMakingPoll(true)}
                  onGroup={canGroup ? () => setMakingGroup(true) : undefined}
                  gifsOpen={!!gifsAt}
                  onGifs={(button) => setGifsAt(gifsAt ? null : button)}
                  onSchedule={
                    api.scheduling && text.trim() && files.length === 0
                      ? setSchedulingFrom
                      : undefined
                  }
                  scheduleDisabled={sending || waiting}
                />
                <button
                  type="button"
                  className="icon-button emoji-button"
                  aria-label={t('communities.addEmoji')}
                  aria-haspopup="dialog"
                  aria-expanded={!!emojiFor}
                  title={t('communities.emoji')}
                  onClick={(e) => {
                    const now = box.current
                    setEmojiFor(
                      emojiFor
                        ? null
                        : {
                            anchor: e.currentTarget,
                            start: now?.selectionStart ?? text.length,
                            end: now?.selectionEnd ?? text.length,
                          },
                    )
                  }}
                >
                  <Icon name="smile" />
                </button>
                <button
                  type="button"
                  className="icon-button mic-button"
                  aria-label={t('communities.recordAVoiceMessage')}
                  title={t('communities.voiceMessageUpTo3')}
                  disabled={sending || sender.tooFast}
                  onClick={() => setRecording(true)}
                >
                  <Icon name="mic" />
                </button>
                <textarea
                  onPaste={(e) => {
                    if (e.clipboardData.files.length === 0) return
                    e.preventDefault()
                    addFiles(e.clipboardData.files)
                  }}
                  ref={box}
                  data-region="composer"
                  aria-label={label}
                  placeholder={label}
                  value={text}
                  maxLength={MAX_MESSAGE}
                  rows={1}
                  // A textarea may not take aria-expanded (ARIA in HTML); the
                  // list it suggests from is announced by aria-autocomplete.
                  aria-autocomplete="list"
                  onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
                  onKeyDown={onKeyDown}
                  onBlur={suggest.close}
                />
                <div className="send-split">
                  <button
                    type="submit"
                    disabled={sending || waiting}
                    // Dim until there is something to send (ADR 0093).
                    className={!text.trim() && files.length === 0 ? 'nothing-yet' : undefined}
                  >
                    {uploading ??
                      (phone ? (
                        <>
                          <Icon name="send" />
                          <span className="visually-hidden">{t('phone.send')}</span>
                        </>
                      ) : (
                        t('communities.send')
                      ))}
                  </button>
                  {api.scheduling && !phone && (
                    <button
                      type="button"
                      className={
                        !text.trim() || files.length > 0
                          ? 'schedule-button nothing-yet'
                          : 'schedule-button'
                      }
                      aria-label={t('scheduled.scheduleMessage')}
                      title={
                        files.length > 0 ? t('scheduled.onlyText') : t('scheduled.scheduleMessage')
                      }
                      aria-haspopup="dialog"
                      aria-expanded={!!schedulingFrom}
                      disabled={sending || waiting || files.length > 0 || !text.trim()}
                      onClick={(e) => setSchedulingFrom(e.currentTarget)}
                    >
                      <Icon name="chevron" />
                    </button>
                  )}
                </div>
              </form>
            )}
            <p className="composer-hint">
              {recording && !voice
                ? t('communities.escapeCancelsARecordingStops')
                : voice
                  ? '\u00a0'
                  : t('communities.enterToSendShiftEnter')}
              {slowMode > 0 && (!recording || sender.paceLeft > 0) && (
                <span className="slow-mode-hint" aria-live="polite">
                  <Icon name="clock" />
                  {sender.paceLeft > 0
                    ? t('communities.slowModeYouCanSend', { value: formatWait(sender.paceLeft) })
                    : t('communities.slowModeOneMessageEvery', { value: paceLabel(slowMode) })}
                </span>
              )}
            </p>
            {makingPoll && (
              <PollDialog onSend={sender.sendPoll} onClose={() => setMakingPoll(false)} />
            )}
            {makingGroup && (
              <GroupDialog onSend={sender.sendGroup} onClose={() => setMakingGroup(false)} />
            )}
            {gifsAt && (
              <Popover
                anchor={gifsAt}
                around={gifsAt.closest<HTMLElement>('.composer')}
                side="above"
                label={t('communities.gifs')}
                className="gif-popover"
                onClose={() => setGifsAt(null)}
              >
                <GifPicker
                  onPick={(gif) => {
                    setGifsAt(null)
                    sender.sendAlone({ gif })
                  }}
                  {...(canSticker
                    ? {
                        stickers: stickers.list,
                        onSticker: (sticker: Sticker) => {
                          setGifsAt(null)
                          sender.sendAlone({ sticker })
                        },
                        onAddStickers: addStickers,
                      }
                    : {})}
                />
              </Popover>
            )}
            {emojiFor && (
              <Popover
                anchor={emojiFor.anchor}
                around={emojiFor.anchor.closest<HTMLElement>('.composer')}
                side="above"
                label={t('communities.emoji')}
                className="reaction-popover composer-emoji"
                onClose={() => setEmojiFor(null)}
              >
                <EmojiPicker onPick={insertEmoji} />
              </Popover>
            )}
          </>
        )}
      </div>
    </>
  )
}
