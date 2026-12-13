// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { play, updateSoundSettings, useSoundSettings } from '../sounds/sounds'
import { playEffect } from '../soundboard/effects'
import { useState } from 'react'
import { askWebNotificationPermission, isDesktop, webNotificationPermission } from '../platform'
import { updateNotificationSettings, useNotificationSettings } from './notifications'

/**
 * Settings → Notifications, on the desktop and on the web (ADR 0014, 0018).
 * Levels for single communities, channels and conversations are set from their
 * own menus.
 */
export function NotificationSettingsSection() {
  const { t } = useTranslation()
  const settings = useNotificationSettings()
  const [permission, setPermission] = useState(webNotificationPermission)

  return (
    <section aria-label={t('notifications.notifications')} className="stack-form">
      <h2>{t('notifications.notifications')}</h2>
      {!isDesktop && permission === 'unsupported' && (
        <p className="muted">{t('notifications.thisBrowserCannotShowNotifications')}</p>
      )}
      {!isDesktop && permission === 'denied' && (
        <p className="form-info">{t('notifications.notificationsAreBlockedForThis')}</p>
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
      <label className="checkbox">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => updateNotificationSettings({ enabled: e.target.checked })}
        />
        {t('notifications.notifyMeOfNewMessages')}
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={settings.preview}
          disabled={!settings.enabled}
          onChange={(e) => updateNotificationSettings({ preview: e.target.checked })}
        />
        {isDesktop
          ? t('notifications.showTheMessageTextWindows')
          : t('notifications.showTheMessageTextThe')}
      </label>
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
      <legend>{t('notifications.sounds')}</legend>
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
      <label className="checkbox">
        <input
          type="checkbox"
          checked={s.voice}
          onChange={(e) => updateSoundSettings({ voice: e.target.checked })}
        />
        {t('notifications.voiceChannelSoundsJoiningAnd')}
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={s.messages}
          onChange={(e) => updateSoundSettings({ messages: e.target.checked })}
        />
        {t('notifications.messageSoundsDirectMessagesAnd')}
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={s.effects}
          onChange={(e) => updateSoundSettings({ effects: e.target.checked })}
        />
        {t('notifications.soundEffectsOthersPlayIn')}
      </label>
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
