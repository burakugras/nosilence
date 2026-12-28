// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { play, updateSoundSettings, useSoundSettings } from '../sounds/sounds'
import { playEffect } from '../soundboard/effects'
import { useState } from 'react'
import { askWebNotificationPermission, isDesktop, webNotificationPermission } from '../platform'
import { updateNotificationSettings, useNotificationSettings } from './notifications'
import { ToggleRow } from '../ui/ToggleRow'

/**
 * Settings → Notifications, on the desktop and on the web (ADR 0014, 0018).
 * Levels for single communities, channels and conversations are set from their
 * own menus.
 */
export function NotificationSettingsSection() {
  const { t } = useTranslation()
  const settings = useNotificationSettings()
  const [permission, setPermission] = useState(webNotificationPermission)
  // The browser said no (ADR 0098): nothing can show, so the switch says so.
  const blocked = !isDesktop && permission === 'denied'

  return (
    <section aria-label={t('notifications.notifications')} className="stack-form">
      <h2>{t('notifications.notifications')}</h2>
      {!isDesktop && permission === 'unsupported' && (
        <p className="muted">{t('notifications.thisBrowserCannotShowNotifications')}</p>
      )}
      {blocked && (
        <div className="banner inline notifications-blocked" role="status">
          <strong>{t('notifications.browserBlocksThem')}</strong>
          <p>{t('notifications.notificationsAreBlockedForThis')}</p>
        </div>
      )}
      {!isDesktop && permission === 'default' && (
        <p>
          <button
            type="button"
            onClick={() =>
              void askWebNotificationPermission().then(() =>
                setPermission(webNotificationPermission()),
              )
            }
          >
            {t('notifications.allowNotificationsInThisBrowser')}
          </button>
        </p>
      )}
      <div className="toggle-rows">
        <ToggleRow
          label={t('notifications.notifyMe')}
          hint={t('notifications.notifyMeHint')}
          checked={settings.enabled && !blocked}
          disabled={blocked}
          onChange={(on) => updateNotificationSettings({ enabled: on })}
        />
        <ToggleRow
          label={t('notifications.showText')}
          hint={
            isDesktop ? t('notifications.showTextHintWindows') : t('notifications.showTextHint')
          }
          checked={settings.preview}
          disabled={!settings.enabled || blocked}
          onChange={(on) => updateNotificationSettings({ preview: on })}
        />
      </div>
      <p className="muted">{t('notifications.toChangeHowACommunity')}</p>
      <SoundSettings />
    </section>
  )
}

/** Interaction sounds (ADR 0020): how loud, and which groups. */
function SoundSettings() {
  const { t } = useTranslation()
  const s = useSoundSettings()
  return (
    <fieldset className="sound-settings">
      <legend className="setting-heading">{t('notifications.sounds')}</legend>
      {/* One row: the label, the slider and a sample (not a <label>: the form's
          label rule would stack them). */}
      <div className="volume-row">
        <label htmlFor="sound-volume">{t('notifications.volume')}</label>
        <input
          id="sound-volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.volume}
          aria-valuetext={`${Math.round(s.volume * 100)}%`}
          onChange={(e) => updateSoundSettings({ volume: Number(e.target.value) })}
        />
        <button type="button" className="secondary" onClick={() => play('join')}>
          {t('notifications.playASample')}
        </button>
      </div>
      <div className="toggle-rows">
        <ToggleRow
          label={t('notifications.voiceSounds')}
          hint={t('notifications.voiceSoundsHint')}
          checked={s.voice}
          onChange={(on) => updateSoundSettings({ voice: on })}
        />
        <ToggleRow
          label={t('notifications.messageSounds')}
          hint={t('notifications.messageSoundsHint')}
          checked={s.messages}
          onChange={(on) => updateSoundSettings({ messages: on })}
        />
        <ToggleRow
          label={t('notifications.soundEffectsOthersPlayIn')}
          checked={s.effects}
          onChange={(on) => updateSoundSettings({ effects: on })}
        />
      </div>
      {s.effects && (
        <div className="volume-row">
          <label htmlFor="effects-volume">{t('notifications.effectsVolume')}</label>
          <input
            id="effects-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.effectsVolume}
            aria-valuetext={`${Math.round(s.effectsVolume * 100)}%`}
            onChange={(e) => updateSoundSettings({ effectsVolume: Number(e.target.value) })}
          />
          <button
            type="button"
            className="secondary"
            onClick={() => playEffect('tada', s.effectsVolume)}
          >
            {t('notifications.playASample')}
          </button>
        </div>
      )}
    </fieldset>
  )
}
