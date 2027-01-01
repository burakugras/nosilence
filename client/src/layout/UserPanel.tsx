// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { ariaKeys, KEYS, withKeys } from '../shortcuts/keys'
import { useState, type CSSProperties, type FormEvent } from 'react'
import type { StatusChoice, User } from '../api/accounts'
import { ApiError } from '../api/http'
import { saveStatus } from '../api/profile'
import { FormMessage } from '../components/Field'
import { setMyProfile, useMyProfile } from '../presence/myProfile'
import { endOf, liveStatusText, type Ending, type Status } from '../presence/status'
import { openUserSettings } from '../settings/settingsDialog'
import { Avatar } from '../ui/Avatar'
import { figureFor } from '../ui/colors'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { toggleDeafen, toggleMute, useControls } from '../voice/callState'
import { GameLine } from '../games/GameViews'
import { useGames } from '../games/games'

/** The choices; each is named by `layout.status_<value>` and hinted by `layout.statusHint_<value>`. */
const CHOICES: { value: StatusChoice; dot: Status }[] = [
  { value: 'online', dot: 'online' },
  { value: 'dnd', dot: 'dnd' },
  { value: 'invisible', dot: 'offline' },
]

const dotOf = (choice: StatusChoice): Status =>
  CHOICES.find((c) => c.value === choice)?.dot ?? 'online'

/** Bottom left: who is signed in, status, mute, deafen and settings (ADR 0016, 0017). */
export function UserPanel({ user }: { user: User }) {
  const { t } = useTranslation()
  const { muted, deafened } = useControls()
  const profile = useMyProfile()
  const { playing } = useGames()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const text = liveStatusText(profile.status_text, profile.status_expires_at)
  const second = text ?? (user.username ? `@${user.username}` : '')
  // A thin strip in the person's own colours, the ones their picture uses (ADR 0093).
  const figure = figureFor(user.id, profile.look)
  const colours = { '--you-a': figure.fg, '--you-b': figure.accent } as CSSProperties
  return (
    <div className="user-panel" aria-label={t('layout.you')} style={colours}>
      <button
        type="button"
        className="who-button"
        aria-haspopup="dialog"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Avatar
          id={user.id}
          name={user.display_name}
          avatar={profile.avatar}
          status={dotOf(profile.status)}
        />
        <span className="who">
          <strong title={user.display_name}>{user.display_name}</strong>
          {/* What others see first (ADR 0117): the game, while it is shown. */}
          {playing ? (
            <GameLine game={{ name: playing, since: '' }} short />
          ) : (
            <span title={second || undefined}>{second}</span>
          )}
        </span>
        {/* After the visible text, so the name starts with what is seen (WCAG 2.5.3). */}
        <span className="visually-hidden">
          {t('layout.setYourStatus', {
            value: t(`layout.status_${profile.status}`),
          })}
        </span>
      </button>
      <button
        type="button"
        className={muted ? 'icon-button off' : 'icon-button'}
        aria-pressed={muted}
        aria-label={t('layout.mute')}
        title={withKeys(muted ? t('layout.unmute') : t('layout.mute'), KEYS.mute)}
        aria-keyshortcuts={ariaKeys(KEYS.mute)}
        onClick={toggleMute}
      >
        <Icon name={muted ? 'micOff' : 'mic'} />
      </button>
      <button
        type="button"
        className={deafened ? 'icon-button off' : 'icon-button'}
        aria-pressed={deafened}
        aria-label={t('layout.deafen')}
        title={withKeys(
          deafened ? t('layout.undeafen') : t('layout.deafenHearNothing'),
          KEYS.deafen,
        )}
        aria-keyshortcuts={ariaKeys(KEYS.deafen)}
        onClick={toggleDeafen}
      >
        <Icon name={deafened ? 'headphonesOff' : 'headphones'} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={t('layout.settings')}
        title={t('layout.settings')}
        onClick={() => openUserSettings()}
      >
        <Icon name="gear" />
      </button>
      {anchor && <StatusMenu userId={user.id} anchor={anchor} onClose={() => setAnchor(null)} />}
    </div>
  )
}

function StatusMenu({
  userId,
  anchor,
  onClose,
}: {
  userId: string
  anchor: HTMLElement
  onClose: () => void
}) {
  const { t } = useTranslation()
  const profile = useMyProfile()
  const current = liveStatusText(profile.status_text, profile.status_expires_at) ?? ''
  const [text, setText] = useState(current)
  const [ending, setEnding] = useState<Ending>('never')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function save(change: {
    status?: StatusChoice
    text?: string
    expires_at?: string | null
  }) {
    setBusy(true)
    setError(undefined)
    try {
      const user = await saveStatus({
        status: change.status ?? profile.status,
        text: change.text ?? current,
        expires_at: change.expires_at !== undefined ? change.expires_at : profile.status_expires_at,
      })
      setMyProfile({ ...user, id: userId })
      return true
    } catch (e) {
      setError(
        e instanceof ApiError ? (e.field('status_text') ?? e.message) : t('layout.couldNotSave'),
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (await save({ text: text.trim(), expires_at: text.trim() ? endOf(ending) : null })) onClose()
  }

  return (
    <Popover
      anchor={anchor}
      around={anchor.closest<HTMLElement>('.user-panel')}
      align="box"
      side="above"
      label={t('layout.yourStatus')}
      className="status-menu"
      onClose={onClose}
    >
      <div className="menu" role="radiogroup" aria-label={t('layout.status')}>
        {CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={profile.status === c.value}
            disabled={busy}
            onClick={() => void save({ status: c.value })}
          >
            <span className={`presence-dot ${c.dot}`} aria-hidden="true" />
            <span className="status-option">
              <span>{t(`layout.status_${c.value}`)}</span>
              <span className="hint">{t(`layout.statusHint_${c.value}`)}</span>
            </span>
          </button>
        ))}
      </div>
      <form className="status-text-form" onSubmit={(e) => void onSubmit(e)}>
        <label>
          <span>{t('layout.statusText')}</span>
          <input
            value={text}
            maxLength={60}
            placeholder={t('layout.whatAreYouUpTo')}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label>
          <span>{t('layout.clearAfter')}</span>
          <select value={ending} onChange={(e) => setEnding(e.target.value as Ending)}>
            <option value="never">{t('layout.never')}</option>
            <option value="1h">{t('layout.n1Hour')}</option>
            <option value="4h">{t('layout.n4Hours')}</option>
            <option value="today">{t('layout.today')}</option>
          </select>
        </label>
        <div className="row-buttons">
          <button type="submit" disabled={busy}>
            {t('layout.save')}
          </button>
          {current && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() =>
                void save({ text: '', expires_at: null }).then((ok) => ok && onClose())
              }
            >
              {t('layout.clear')}
            </button>
          )}
        </div>
        <FormMessage reserve={false} text={error} />
      </form>
    </Popover>
  )
}
