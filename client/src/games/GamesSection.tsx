// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { desktopWindowPrograms } from '../platform'
import { Icon } from '../ui/Icon'
import { ToggleRow } from '../ui/ToggleRow'
import { addGame, NAME_MAX, removeGame, setShare, useGames, type Program } from './games'

/**
 * Settings → Games (ADR 0117), on the desktop app: whether the game being
 * played shows, and the user's own games beside Steam's. A game is added from
 * the programs with a window open now, and can be renamed.
 */
export function GamesSection({
  programs = desktopWindowPrograms,
}: {
  programs?: () => Promise<Program[]>
}) {
  const { t } = useTranslation()
  const { share, games, playing } = useGames()
  const [open, setOpen] = useState<Program[] | null>(null)
  const [loading, setLoading] = useState(false)

  async function look() {
    setLoading(true)
    try {
      setOpen(await programs())
    } catch {
      setOpen([])
    } finally {
      setLoading(false)
    }
  }

  const added = (exe: string) => games.some((g) => g.exe.toLowerCase() === exe.toLowerCase())

  return (
    <section aria-label={t('settings.sections.games')} className="stack-form games-section">
      <h2>{t('settings.sections.games')}</h2>
      <div className="toggle-rows">
        <ToggleRow
          label={t('games.showToggle')}
          hint={t('games.showHint')}
          checked={share === 'yes'}
          onChange={(on) => setShare(on ? 'yes' : 'no')}
        />
      </div>
      {share === 'yes' && playing && (
        <p className="games-now" role="status">
          <Icon name="gamepad" />
          {t('games.nowShowing', { name: playing })}
        </p>
      )}
      <p className="muted">{t('games.steamHint')}</p>

      <h3 className="setting-heading">{t('games.yourGames')}</h3>
      {games.length === 0 ? (
        <p className="muted">{t('games.noGames')}</p>
      ) : (
        <ul className="games-list">
          {games.map((g) => (
            <li key={g.exe}>
              <input
                aria-label={t('games.nameFor', { exe: g.exe })}
                defaultValue={g.name}
                maxLength={NAME_MAX}
                onBlur={(e) => {
                  if (e.target.value.trim()) addGame({ exe: g.exe, name: e.target.value })
                  else e.target.value = g.name
                }}
              />
              <code className="games-exe">{g.exe}</code>
              <button
                type="button"
                className="icon-button"
                aria-label={t('games.remove', { name: g.name })}
                title={t('games.removeShort')}
                onClick={() => removeGame(g.exe)}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {open === null ? (
        <p>
          <button
            type="button"
            className="secondary"
            disabled={loading}
            onClick={() => void look()}
          >
            <Icon name="plus" />
            {t('games.addGame')}
          </button>
        </p>
      ) : (
        <div className="games-picker">
          <p className="muted">{t('games.pickHint')}</p>
          {open.length === 0 ? (
            <p className="muted">{t('games.noPrograms')}</p>
          ) : (
            <ul className="games-list">
              {open.map((p) => (
                <li key={p.exe}>
                  <span className="games-program">
                    <span className="games-title">{p.title}</span>
                    <code className="games-exe">{p.exe}</code>
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    disabled={added(p.exe)}
                    onClick={() => addGame({ exe: p.exe, name: p.title })}
                  >
                    {added(p.exe) ? t('games.added') : t('games.add')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p>
            <button type="button" className="secondary" onClick={() => void look()}>
              {t('games.lookAgain')}
            </button>{' '}
            <button type="button" className="link-button" onClick={() => setOpen(null)}>
              {t('games.done')}
            </button>
          </p>
        </div>
      )}
    </section>
  )
}
