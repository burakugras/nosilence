// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type ReactNode } from 'react'
import type { Message } from '../../api/messages'
import { Attachments } from '../../attachments/Attachments'
import { ForwardedFrom, ForwardedMark } from '../../forward/ForwardedFrom'
import { LinkCard } from '../../links/LinkCard'
import { Icon } from '../../ui/Icon'
import { StickerImage } from '../../ui/StickerImage'
import { GroupView } from '../GroupView'
import { MessageText } from '../MessageText'
import { PollView } from '../PollView'
import { useStickerView } from '../stickerContext'
import { WebhookCard } from '../WebhookPost'
import { EditBox } from './EditBox'
import type { RowProps } from './rowActions'

/** A sticker message (ADR 0065): the community's picture, large; or a note once deleted. */
function MessageSticker({ id }: { id: string }) {
  const { t } = useTranslation()
  const { byId, loaded } = useStickerView()
  const [pointed, setPointed] = useState(false)
  const sticker = byId.get(id)
  if (!sticker)
    return loaded ? (
      <p className="message-text sticker-gone">{t('communities.stickerRemoved')}</p>
    ) : (
      <span className="message-sticker sticker-loading" style={{ width: 160, height: 160 }} />
    )
  return (
    <span
      className="message-sticker"
      onMouseEnter={() => setPointed(true)}
      onMouseLeave={() => setPointed(false)}
    >
      <StickerImage sticker={sticker} active={pointed} square={false} />
    </span>
  )
}

/** A forwarded copy's content (ADR 0043): marked, behind one bar, with its origin. */
function wrapForwarded(m: Message, content: ReactNode) {
  if (!m.forwarded || m.deleted) return content
  return (
    <div className="forwarded-content">
      <ForwardedMark />
      {content}
      <ForwardedFrom forwarded={m.forwarded} />
    </div>
  )
}

/** What a message holds: its words, poll, sticker, card and files, or why they are not shown. */
export function MessageBody({
  m,
  editing,
  isHidden,
  currentUserId,
  usernames,
  wordFilter,
  canDeleteAny,
  canSeeHistory,
  canOpenPerson,
  closed,
  actions,
}: RowProps) {
  const { t } = useTranslation()
  return wrapForwarded(
    m,
    <>
      {m.deleted ? (
        <p className="message-text deleted-text">{t('communities.thisMessageWasDeletedIts')}</p>
      ) : isHidden ? (
        /* The word filter (ADR 0053): hidden, and reported by
                 the app; the reader may still look. */
        <p className="message-text filtered">
          <Icon name="shield" /> {t('communities.hiddenByThisCommunityS')}{' '}
          <button type="button" className="link-button" onClick={() => actions.showAnyway(m.id)}>
            {t('communities.show')}
          </button>
        </p>
      ) : editing ? (
        <EditBox
          wordFilter={wordFilter}
          edit={actions.saveEdit}
          message={m}
          onDone={actions.editDone}
        />
      ) : m.forged ? (
        <p className="message-text locked">
          <Icon name="shield" /> {t('communities.writerNotConfirmed')}
        </p>
      ) : m.locked ? (
        /* End-to-end encrypted with a key that has not reached this
             user yet (ADR 0030): a member's app shares it when online. */
        <p className="message-text locked">
          <Icon name="lock" /> {t('communities.waitingForThisCommunityS')}
        </p>
      ) : m.poll?.kind === 'lfg' ? (
        <GroupView
          message={{ ...m, poll: m.poll }}
          me={currentUserId}
          personOf={actions.personOf}
          canJoin={!closed}
          canEnd={canDeleteAny || m.author?.id === currentUserId}
          onJoin={(join) => actions.vote(m, join ? [0] : [])}
          onEnd={() => actions.finishPoll(m)}
        />
      ) : m.poll ? (
        <PollView
          message={{ ...m, poll: m.poll }}
          question={
            <MessageText
              text={m.text}
              mentioned={(m.mentions ?? []).flatMap((id) => usernames.get(id) ?? [])}
              onMention={canOpenPerson ? actions.openMention : undefined}
              everyone={m.mention}
            />
          }
          canEnd={canDeleteAny || m.author?.id === currentUserId}
          canVote={!closed}
          onVote={(choices) => actions.vote(m, choices)}
          onEnd={() => actions.finishPoll(m)}
          loadVoters={(option) => actions.pollVoters(m.id, option)}
        />
      ) : m.sticker ? (
        <MessageSticker id={m.sticker} />
      ) : m.text || m.edited_at ? (
        /* Formatted (ADR 0035), drawn as elements, never as HTML. */
        <MessageText
          text={m.text}
          mentioned={(m.mentions ?? []).flatMap((id) => usernames.get(id) ?? [])}
          onMention={canOpenPerson ? actions.openMention : undefined}
          everyone={m.mention}
        >
          {m.edited_at &&
            (canSeeHistory && !m.deleted ? (
              <>
                {' '}
                <button
                  type="button"
                  className="edited link-button"
                  title={t('editHistory.open')}
                  aria-haspopup="dialog"
                  onClick={(e) => actions.showHistory(m.id, e.currentTarget)}
                >
                  {t('communities.edited')}
                </button>
              </>
            ) : (
              <span className="edited"> {t('communities.edited')}</span>
            ))}
        </MessageText>
      ) : null}
      {m.embed && !m.deleted && !isHidden && <WebhookCard embed={m.embed} />}
      {m.link && !m.deleted && !isHidden && <LinkCard link={m.link} />}
      {(m.attachments?.length ?? 0) > 0 && !isHidden && <Attachments files={m.attachments!} />}
    </>,
  )
}
