// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import type { Game } from '../presence/status'
import { Icon } from '../ui/Icon'
import { setShare, useGames } from './games'
import { minutesSince, playedFor } from './playedFor'
import { openUserSettings } from '../settings/settingsDialog'

/**
 * "Playing Stardew Valley" under someone's name (ADR 0117); with `long`, for
 * how long too, counted each minute.
 */
export function GameLine({
  game,
  long = false,
  short = false,
}: {
  game: Game
  long?: boolean
  /** Only the name, where room is short (the user panel); the tip says the rest. */
  short?: boolean
}) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    if (!long) return
    const timer = window.setInterval(() => setNow(serverNow()), 60_000)
    return () => window.clearInterval(timer)
  }, [long])
  return (
    <span className="game-line" title={t('games.playing', { name: game.name })}>
      <Icon name="gamepad" />
      <span className="game-line-text">
        {!short && `${t('games.playingShort')} `}
        <strong>{game.name}</strong>
        {long && ` · ${playedFor(minutesSince(game.since, now))}`}
      </span>
    </span>
  )
}

/**
 * The one question (ADR 0117), when the first game is found: show it to
 * friends and fellow members, or not. Settings can change the answer.
 */
export function GameConsent() {
  const { t } = useTranslation()
  const { asking } = useGames()
  if (!asking) return null
  return (
    <section className="game-consent" role="dialog" aria-labelledby="game-consent-title">
      <span className="game-consent-icon" aria-hidden="true">
        <Icon name="gamepad" />
      </span>
      <div className="game-consent-body">
        <h2 id="game-consent-title">{t('games.askTitle', { name: asking })}</h2>
        <p>{t('games.askText')}</p>
        <div className="game-consent-actions">
          <button type="button" className="primary" onClick={() => setShare('yes')}>
            {t('games.show')}
          </button>
          <button type="button" className="secondary" onClick={() => setShare('no')}>
            {t('games.dontShow')}
          </button>
        </div>
        <button type="button" className="link-button" onClick={() => openUserSettings('games')}>
          {t('games.inSettings')}
        </button>
      </div>
    </section>
  )
}
