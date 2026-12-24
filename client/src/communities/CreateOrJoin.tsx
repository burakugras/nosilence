// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * "Create or join" (ADR 0057): a window like the quick switcher's. One field:
 * a name makes a new community, an invite link (or code) opens that invite.
 * Enter does it; Escape or a click outside closes.
 */
import { useEffect, useRef, useState } from 'react'
import { createCommunity, type CommunityTemplate } from '../api/communities'
import { navigate } from '../router'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon, type IconName } from '../ui/Icon'
import { nameError } from '../validation'
import { refreshCommunities } from './communityList'
import { setCreateJoinOpen, useCreateJoinOpen } from './createJoinStore'
import { inviteToken } from './inviteLink'

/** The templates (ADR 0124), in the order shown; ↑ and ↓ in the field move between them. */
const TEMPLATES: { id: CommunityTemplate; icon: IconName }[] = [
  { id: 'blank', icon: 'hash' },
  { id: 'gaming', icon: 'gamepad' },
  { id: 'study', icon: 'bookmark' },
  { id: 'friends', icon: 'people' },
]

export function CreateOrJoin() {
  return useCreateJoinOpen() ? <CreateJoinPanel /> : null
}

function CreateJoinPanel() {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [template, setTemplate] = useState<CommunityTemplate>('blank')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    input.current?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const close = () => setCreateJoinOpen(false)
  const name = typed.trim()
  // A link is an invite; a bare code only when as long as ours (43
  // letters), so a one-word name like "BoardGamesClub2026" stays a name.
  const found = inviteToken(typed)
  const token = found && (found !== name || name.length >= 40) ? found : undefined

  async function go() {
    if (busy || !name) return
    if (token) {
      close()
      navigate(`/invite?token=${encodeURIComponent(token)}`)
      return
    }
    const wrong = nameError(name, 50)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(undefined)
    try {
      const created = await createCommunity(name, template)
      await refreshCommunities()
      close()
      navigate(`/c/${created.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('communities.couldNotCreateItTry'))
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop switcher-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        className="switcher create-join"
        role="dialog"
        aria-modal="true"
        aria-label={t('communities.createOrJoinACommunity')}
      >
        <div className="switcher-field">
          <Icon name={token ? 'invite' : 'plus'} />
          <input
            ref={input}
            value={typed}
            maxLength={300}
            aria-label={t('communities.aNameForANew')}
            placeholder={t('communities.nameANewCommunityOr')}
            onChange={(e) => {
              setTyped(e.target.value)
              setError(undefined)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void go()
              } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && name && !token) {
                e.preventDefault()
                const at = TEMPLATES.findIndex((x) => x.id === template)
                const step = e.key === 'ArrowDown' ? 1 : TEMPLATES.length - 1
                setTemplate(TEMPLATES[(at + step) % TEMPLATES.length].id)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                close()
              } else if (e.key === 'Tab') e.preventDefault()
            }}
          />
        </div>
        {name ? (
          <ul className="switcher-list" aria-label={t('communities.whatEnterDoes')}>
            <li aria-selected="true" onClick={() => void go()}>
              {token ? (
                <span className="switcher-icon">
                  <Icon name="invite" />
                </span>
              ) : (
                <CommunityMark id={name} />
              )}
              <span className="switcher-name">
                {token
                  ? t('communities.openThisInvite')
                  : busy
                    ? t('communities.creating')
                    : t('communities.create', { name })}
              </span>
              <span className="switcher-detail">
                {token
                  ? t('communities.seeTheCommunityThenJoin')
                  : t('communities.aNewCommunityWithYou')}
              </span>
            </li>
          </ul>
        ) : null}
        {name && !token && (
          <div
            className="template-choice"
            role="radiogroup"
            aria-label={t('communities.templates.startFrom')}
          >
            {TEMPLATES.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                tabIndex={-1}
                aria-checked={template === x.id}
                className={`template-card ${x.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setTemplate(x.id)
                  input.current?.focus()
                }}
              >
                <span className="template-icon" aria-hidden="true">
                  <Icon name={x.icon} />
                </span>
                <span className="template-text">
                  <strong>{t(`communities.templates.${x.id}`)}</strong>
                  <span>{t(`communities.templates.${x.id}Channels`)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {!name && (
          <div className="create-join-start">
            <p>
              <Icon name="plus" />
              <span>
                <strong>{t('communities.create2')}</strong>
                {t('communities.typeANameForYour')}
              </span>
            </p>
            <p>
              <Icon name="invite" />
              <span>
                <strong>{t('communities.join')}</strong>
                {t('communities.pasteTheInviteLinkYou')}
              </span>
            </p>
          </div>
        )}
        {error && (
          <p className="create-join-error" role="alert">
            {error}
          </p>
        )}
        <p className="switcher-hints" aria-hidden="true">
          <span>
            <kbd>Enter</kbd> {token ? t('communities.openTheInvite') : t('communities.createHint')}
          </span>
          {name && !token && (
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> {t('communities.templates.hint')}
            </span>
          )}
          <span>
            <kbd>Esc</kbd> {t('communities.close')}
          </span>
        </p>
      </div>
    </div>
  )
}
