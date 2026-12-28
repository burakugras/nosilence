// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../ui/Icon'
import { ShortcutsList } from '../shortcuts/ShortcutsDialog'
import { KEYS, keyLabels } from '../shortcuts/keys'
import type { User } from '../api/accounts'
import { AccountPage } from '../accounts/AccountPage'
import { NotificationSettingsSection } from '../notifications/NotificationSettingsSection'
import { isDesktop } from '../platform'
import { IdentitySection } from '../keys/IdentityViews'
import { PrivacySection } from '../social/PrivacySection'
import { setPlayGifsOn, usePlayGifsOn } from '../gifs/play'
import {
  MESSAGE_LAYOUTS,
  setMessageLayout,
  setTextSize,
  setThemeChoice,
  setTone,
  TEXT_SIZES,
  TONES,
  useMessageLayout,
  useTextSize,
  useThemeChoice,
  useTone,
  type ThemeChoice,
  type Tone,
} from '../theme'
import { SettingsModal, type ModalSection } from '../ui/Modal'
import { AboutSection } from '../updates/UpdateViews'
import { useCallState } from '../voice/callState'
import { VoiceSettingsPanel } from '../voice/VoiceSettingsPanel'
import { SecuritySection } from '../accounts/SecuritySection'
import { GamesSection } from '../games/GamesSection'
import { LanguageSection } from './LanguageSection'
import { ProfileSection } from './ProfileSection'
import { closeDialog, openUserSettings, type UserSettingsSection } from './settingsDialog'

/** All of the user's settings in one window (ADR 0016). */

/** The colours' swatches (their accent and pattern colours, light). */
const TONE_SWATCHES: Record<Tone, string[]> = {
  violet: ['#5b3fd0', '#ffc5e1', '#ffd36e', '#9ee0d2'],
  ocean: ['#0e7490', '#7fd3e6', '#ffb4a2', '#ffe08a'],
  matcha: ['#3e7b3a', '#b5d99c', '#f7d27a', '#e9a7b8'],
  peach: ['#c23b5e', '#ffb38a', '#f7a6c0', '#b8d8f0'],
  graphite: ['#005fb8', '#569cd6', '#4ec9b0', '#c586c0'],
}
/** Each section's mark in the list (ADR 0094). */
const SECTION_ICONS: Record<string, IconName> = {
  profile: 'smile',
  voice: 'mic',
  notifications: 'bell',
  privacy: 'at',
  identity: 'shield',
  appearance: 'sun',
  language: 'chat',
  shortcuts: 'keyboard',
  games: 'gamepad',
  security: 'lock',
  account: 'gear',
  about: 'star',
}

export function UserSettingsDialog({
  section,
  user,
  onUserChange,
  onSignOut,
  onDeleted,
}: {
  section: UserSettingsSection
  user: User
  onUserChange: (user: User) => void
  onSignOut: () => void
  onDeleted: () => void
}) {
  const { micTrack, noiseFailed } = useCallState()
  const { t } = useTranslation()
  const ids = [
    'profile',
    'voice',
    'notifications',
    'privacy',
    'identity',
    'appearance',
    'language',
    'shortcuts',
    // Only the desktop app can see what is played (ADR 0117).
    ...(isDesktop ? (['games'] as const) : []),
    'security',
    'account',
    ...(isDesktop ? (['about'] as const) : []),
  ] as const
  const sections: ModalSection[] = ids.map((id) => ({
    id,
    label: t(`settings.sections.${id}`),
    icon: SECTION_ICONS[id],
  }))
  const current = sections.some((s) => s.id === section) ? section : 'voice'

  return (
    <SettingsModal
      title={t('settings.title')}
      sections={sections}
      current={current}
      onSection={(id) => openUserSettings(id as UserSettingsSection)}
      onClose={closeDialog}
    >
      {current === 'profile' && <ProfileSection user={user} onChange={onUserChange} />}
      {current === 'voice' && (
        <>
          <h2>{t('settings.sections.voice')}</h2>
          <p className="muted">{t('settings.voiceDevice')}</p>
          {/* In a call, the meter shows the microphone actually being sent. */}
          <VoiceSettingsPanel liveTrack={micTrack} noiseFailed={noiseFailed} />
        </>
      )}
      {current === 'notifications' && <NotificationSettingsSection />}
      {current === 'privacy' && <PrivacySection user={user} onChange={onUserChange} />}
      {current === 'identity' && <IdentitySection />}
      {current === 'appearance' && <Appearance />}
      {current === 'language' && <LanguageSection onChange={onUserChange} />}
      {current === 'shortcuts' && (
        <>
          <h2>{t('settings.sections.shortcuts')}</h2>
          <p className="muted">
            {t('settings.shortcutsHint', { keys: keyLabels(KEYS.help).join('+') })}
          </p>
          <ShortcutsList scrolls={false} />
        </>
      )}
      {current === 'games' && <GamesSection />}
      {current === 'security' && <SecuritySection user={user} onChange={onUserChange} />}
      {current === 'account' && (
        <AccountPage user={user} onDeleted={onDeleted} onSignOut={onSignOut} />
      )}
      {current === 'about' && <AboutSection />}
    </SettingsModal>
  )
}

function Appearance() {
  const choice = useThemeChoice()
  const tone = useTone()
  const textSize = useTextSize()
  const messages = useMessageLayout()
  const playGifs = usePlayGifsOn()
  const { t } = useTranslation()
  const modes: [ThemeChoice, string, IconName][] = [
    ['system', t('settings.appearance.system'), 'monitor'],
    ['light', t('settings.appearance.light'), 'sun'],
    ['dark', t('settings.appearance.dark'), 'moon'],
  ]
  return (
    <>
      <h2>{t('settings.sections.appearance')}</h2>
      <fieldset className="stack-form look-form">
        <legend className="setting-heading">{t('settings.appearance.theme')}</legend>
        <div className="theme-cards">
          {modes.map(([value, label, icon]) => (
            <label
              key={value}
              className={choice === value ? 'level-card theme-card on' : 'level-card theme-card'}
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={choice === value}
                onChange={() => setThemeChoice(value)}
              />
              <span className={`theme-preview ${value}`} aria-hidden="true">
                <span className="card" />
              </span>
              <span className="theme-card-label">
                <Icon name={icon} />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="stack-form look-form">
        <legend className="setting-heading">{t('settings.appearance.colour')}</legend>
        <div className="tone-cards">
          {TONES.map((value) => (
            <label
              key={value}
              className={tone === value ? 'level-card tone-card on' : 'level-card tone-card'}
            >
              <input
                type="radio"
                name="tone"
                value={value}
                checked={tone === value}
                onChange={() => setTone(value)}
              />
              <span className="tone-swatch" aria-hidden="true">
                {TONE_SWATCHES[value].map((c, i) => (
                  <span key={i} style={{ background: c }} />
                ))}
              </span>
              {t(`settings.appearance.tones.${value}`)}
            </label>
          ))}
        </div>
        <p className="muted">{t('settings.appearance.colourHint')}</p>
      </fieldset>
      <fieldset className="stack-form look-form">
        <legend className="setting-heading">{t('settings.appearance.textSize')}</legend>
        <div className="size-cards">
          {TEXT_SIZES.map((value) => (
            <label
              key={value}
              className={textSize === value ? 'level-card size-card on' : 'level-card size-card'}
            >
              <input
                type="radio"
                name="text-size"
                value={value}
                checked={textSize === value}
                onChange={() => setTextSize(value)}
              />
              <span className={`size-sample ${value}`} aria-hidden="true">
                Aa
              </span>
              {t(`settings.appearance.textSizes.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="stack-form look-form">
        <legend className="setting-heading">{t('settings.appearance.messages')}</legend>
        <div className="size-cards two">
          {MESSAGE_LAYOUTS.map((value) => (
            <label
              key={value}
              className={messages === value ? 'level-card size-card on' : 'level-card size-card'}
            >
              <input
                type="radio"
                name="message-layout"
                value={value}
                checked={messages === value}
                onChange={() => setMessageLayout(value)}
              />
              <span className={`messages-sample ${value}`} aria-hidden="true">
                {['', 'more', '', 'more'].map((kind, i) => (
                  <span key={i} className={kind} />
                ))}
              </span>
              {t(`settings.appearance.messageLayouts.${value}`)}
            </label>
          ))}
        </div>
        <p className="muted">{t('settings.appearance.lookHint')}</p>
      </fieldset>
      <fieldset className="stack-form look-form">
        <legend className="setting-heading">{t('settings.appearance.motion')}</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={playGifs}
            onChange={(e) => setPlayGifsOn(e.target.checked)}
          />
          {t('settings.appearance.playGifs')}
        </label>
        <p className="muted">{t('settings.appearance.gifsHint')}</p>
      </fieldset>
    </>
  )
}
