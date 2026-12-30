// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { useTranslation } from 'react-i18next'
import { useEffect, useId, useState, type ReactNode } from 'react'
import type { Message, Poll, Reactors } from '../api/messages'
import { noVotes, pollEnded, share, timeLeft, toggleChoice } from './polls'
import { reactorsText } from './reactions'
import { Icon } from '../ui/Icon'

/** The time now, again every 30 seconds while `ticking` (a poll's time left). */
function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => setNow(serverNow()), 30_000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}

/**
 * A poll in a message (ADR 0039): the question, each option with its share
 * of the voters (shown to everyone), and who picked it on hover. Clicking an option votes (or
 * takes the vote back); with several answers allowed, each one toggles.
 */
export function PollView({
  message,
  question: questionText,
  canEnd,
  canVote,
  onVote,
  onEnd,
  loadVoters,
}: {
  message: Message & { poll: Poll }
  /** The question, drawn as the message's text (formatting, mentions, emoji). */
  question: ReactNode
  /** The author, or a moderator or the owner in a community. */
  canEnd: boolean
  /** False when the user cannot write here (timed out, blocked). */
  canVote: boolean
  onVote: (choices: number[]) => void
  onEnd: () => void
  loadVoters: (option: number) => Promise<Reactors>
}) {
  const { t } = useTranslation()
  const { poll } = message
  const votes = message.poll_votes ?? noVotes(poll)
  const now = useNow(!pollEnded(poll))
  const ended = pollEnded(poll, now)
  const voted = votes.mine.length > 0
  const top = Math.max(...votes.counts)
  const choices = poll.choices ?? []
  const question = useId()
  // Ended: who won, or a tie (ADR 0114); no votes, no winner.
  const winners =
    ended && top > 0 ? choices.flatMap((_, i) => (votes.counts[i] === top ? [i] : [])) : []

  return (
    <div className={ended ? 'poll ended' : 'poll'} role="group" aria-labelledby={question}>
      <div id={question} className="poll-question">
        {questionText}
      </div>
      <p className="poll-kind muted">
        {poll.multiple ? t('communities.selectOneOrMoreAnswers') : t('communities.selectOneAnswer')}
        {/* With several answers the shares add up to more than 100% (ADR 0114). */}
        {poll.multiple && (
          <>
            {' · '}
            {t('communities.sharesOfVoters')}
          </>
        )}
      </p>
      <div
        className="poll-choices"
        role={poll.multiple ? 'group' : 'radiogroup'}
        aria-labelledby={question}
      >
        {choices.map((label, i) => (
          <PollChoice
            key={i}
            label={label}
            count={votes.counts[i] ?? 0}
            percent={share(votes.counts[i] ?? 0, votes.voters)}
            anyVotes={votes.voters > 0}
            picked={votes.mine.includes(i)}
            winner={winners.includes(i)}
            ended={ended}
            multiple={poll.multiple}
            disabled={ended || !canVote}
            onPick={() => onVote(toggleChoice(poll, votes.mine, i))}
            loadVoters={() => loadVoters(i)}
          />
        ))}
      </div>
      <p className="poll-footer muted">
        <span>
          {poll.multiple
            ? t('communities.voterCount', { count: votes.voters })
            : t('communities.voteCount', { count: votes.voters })}
        </span>
        <span aria-hidden="true">·</span>
        <span>{timeLeft(poll, now)}</span>
        {winners.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <strong className="poll-result">
              {winners.length === 1
                ? t('communities.pollWon', { choice: choices[winners[0]] })
                : t('communities.pollTie')}
            </strong>
          </>
        )}
        {voted && !ended && canVote && (
          <>
            <span aria-hidden="true">·</span>
            <button type="button" className="link-button" onClick={() => onVote([])}>
              {t('communities.removeVote')}
            </button>
          </>
        )}
        {canEnd && !ended && (
          <>
            <span aria-hidden="true">·</span>
            <button type="button" className="link-button" onClick={onEnd}>
              {t('communities.endPoll')}
            </button>
          </>
        )}
      </p>
    </div>
  )
}

function PollChoice({
  label,
  count,
  percent,
  anyVotes,
  picked,
  winner,
  ended,
  multiple,
  disabled,
  onPick,
  loadVoters,
}: {
  label: string
  count: number
  percent: number
  /** Before the first vote no option shows "0% · 0" (ADR 0145). */
  anyVotes: boolean
  picked: boolean
  winner: boolean
  /** Ended: no marks to pick with; the winner has a check (ADR 0114). */
  ended: boolean
  multiple: boolean
  disabled: boolean
  onPick: () => void
  loadVoters: () => Promise<Reactors>
}) {
  const [who, setWho] = useState<{ count: number; text: string } | null>(null)
  const [open, setOpen] = useState(false)
  const tip = useId()

  const show = () => {
    if (count === 0) return
    setOpen(true)
    if (who?.count === count) return
    loadVoters()
      .then((v) => setWho({ count, text: reactorsText(v) }))
      .catch(() => undefined)
  }

  const classes = ['poll-choice', picked && 'picked', winner && 'winner'].filter(Boolean)
  return (
    <div className="poll-choice-wrap">
      <button
        type="button"
        className={classes.join(' ')}
        role={multiple ? 'checkbox' : 'radio'}
        aria-checked={picked}
        aria-label={anyVotes ? `${label}, ${count} (${percent}%)` : label}
        aria-describedby={open && who ? tip : undefined}
        disabled={disabled}
        onClick={onPick}
        onMouseEnter={show}
        onMouseLeave={() => setOpen(false)}
        onFocus={show}
        onBlur={() => setOpen(false)}
      >
        <span className="poll-bar" style={{ width: `${percent}%` }} aria-hidden="true" />
        {ended ? (
          <span className="poll-won" aria-hidden="true">
            {winner && <Icon name="check" />}
          </span>
        ) : (
          <span className={multiple ? 'poll-mark square' : 'poll-mark'} aria-hidden="true" />
        )}
        <span className="poll-label">{label}</span>
        {anyVotes && (
          <span className="poll-count" aria-hidden="true">
            {percent}% · {count}
          </span>
        )}
      </button>
      {open && who && (
        <span id={tip} role="tooltip" className="reaction-tooltip">
          {who.text}
        </span>
      )}
    </div>
  )
}
