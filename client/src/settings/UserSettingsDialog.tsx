// SPDX-License-Identifier: AGPL-3.0-only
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
  setThemeChoice,
  setTone,
  TONES,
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
import { ProfileSection } from './ProfileSection'
import { closeDialog, openUserSettings, type UserSettingsSection } from './settingsDialog'

/** All of the user's settings in one window (ADR 0016). */

/** The colours' names and swatches (their accent and pattern colours, light). */
const TONE_NAMES: Record<Tone, string> = {
  violet: 'Violet',
  ocean: 'Ocean',
  matcha: 'Matcha',
  peach: 'Peach',
}
const TONE_SWATCHES: Record<Tone, string[]> = {
  violet: ['#5b3fd0', '#ffc5e1', '#ffd36e', '#9ee0d2'],
  ocean: ['#0e7490', '#7fd3e6', '#ffb4a2', '#ffe08a'],
  matcha: ['#3e7b3a', '#b5d99c', '#f7d27a', '#e9a7b8'],
  peach: ['#c23b5e', '#ffb38a', '#f7a6c0', '#b8d8f0'],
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
  const sections: ModalSection[] = [
    { id: 'profile', label: 'Profile' },
    { id: 'voice', label: 'Voice and video' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'privacy', label: 'Username and privacy' },
    { id: 'identity', label: 'Call identity' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'shortcuts', label: 'Keyboard shortcuts' },
    { id: 'security', label: 'Security' },
    { id: 'account', label: 'Account' },
    ...(isDesktop ? [{ id: 'about', label: 'About' }] : []),
  ]
  const current = sections.some((s) => s.id === section) ? section : 'voice'

  return (
    <SettingsModal
      title="Settings"
      sections={sections}
      current={current}
      onSection={(id) => openUserSettings(id as UserSettingsSection)}
      onClose={closeDialog}
    >
      {current === 'profile' && <ProfileSection user={user} onChange={onUserChange} />}
      {current === 'voice' && (
        <>
          <h2>Voice and video</h2>
          <p className="muted">These settings belong to this device and browser.</p>
          {/* In a call, the meter shows the microphone actually being sent. */}
          <VoiceSettingsPanel liveTrack={micTrack} noiseFailed={noiseFailed} />
        </>
      )}
      {current === 'notifications' && <NotificationSettingsSection />}
      {current === 'privacy' && <PrivacySection user={user} onChange={onUserChange} />}
      {current === 'identity' && <IdentitySection />}
      {current === 'appearance' && <Appearance />}
      {current === 'shortcuts' && (
        <>
          <h2>Keyboard shortcuts</h2>
          <p className="muted">
            They work while the app is in front. Press {keyLabels(KEYS.help).join('+')} anywhere to
            see them.
          </p>
          <ShortcutsList />
        </>
      )}
      {current === 'security' && <SecuritySection />}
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
  const playGifs = usePlayGifsOn()
  const modes: [ThemeChoice, string, IconName][] = [
    ['system', 'Follow the system', 'monitor'],
    ['light', 'Light', 'sun'],
    ['dark', 'Dark', 'moon'],
  ]
  return (
    <>
      <h2>Appearance</h2>
      <fieldset className="stack-form" style={{ border: 0, padding: 0 }}>
        <legend className="section-title" style={{ padding: 0 }}>
          Theme
        </legend>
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
      <fieldset className="stack-form" style={{ border: 0, padding: 0 }}>
        <legend className="section-title" style={{ padding: 0 }}>
          Colour
        </legend>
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
              {TONE_NAMES[value]}
            </label>
          ))}
        </div>
        <p className="muted">Each colour has a light and a dark version, picked by the theme.</p>
      </fieldset>
      <fieldset className="stack-form" style={{ border: 0, padding: 0 }}>
        <legend className="section-title" style={{ padding: 0 }}>
          Motion
        </legend>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={playGifs}
            onChange={(e) => setPlayGifsOn(e.target.checked)}
          />
          Play GIFs automatically
        </label>
        <p className="muted">
          GIFs also stay still when your system asks for less motion or this window is in the
          background. Point at one to play it.
        </p>
      </fieldset>
    </>
  )
}
