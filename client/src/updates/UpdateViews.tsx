// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { t } from '../i18n'
import { useEffect, useState } from 'react'
import { appVersion } from '../platform'
import {
  checkForUpdates,
  dismissUpdateBanner,
  installUpdate,
  useBannerDismissed,
  useUpdateState,
} from './updates'

/** Shown at the top of the desktop app once a new version is downloaded. */
export function UpdateBanner() {
  const { t } = useTranslation()
  const state = useUpdateState()
  const dismissed = useBannerDismissed()
  if (state.status === 'installing')
    return (
      <p className="update-banner" role="status">
        {t('updates.installingNosilence', { version: state.version })}
      </p>
    )
  if (state.status !== 'ready' || dismissed) return null
  return (
    <div className="update-banner" role="status">
      {t('updates.bannerReady', { version: state.version })}{' '}
      <button type="button" onClick={() => void installUpdate()}>
        {t('updates.restartNow')}
      </button>{' '}
      <button type="button" className="link-button" onClick={dismissUpdateBanner}>
        {t('updates.later')}
      </button>
    </div>
  )
}

const MESSAGES: Partial<Record<ReturnType<typeof useUpdateState>['status'], string>> = {
  get checking() {
    return t('updates.checking')
  },
  get latest() {
    return t('updates.latest')
  },
  get unpublished() {
    return t('updates.unpublished')
  },
  get unverified() {
    return t('updates.unverified')
  },
  get failed() {
    return t('updates.failed')
  },
}

/**
 * Bottom right corner of the desktop app, signed in or not: the version and
 * "Check for updates", or "Restart" once a new version is downloaded.
 */
export function UpdateCorner() {
  const { t } = useTranslation()
  const state = useUpdateState()
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    appVersion()
      .then(setVersion)
      .catch(() => setVersion(null))
  }, [])

  return (
    <footer className="update-corner" aria-label={t('updates.appVersion')}>
      <span>Nosilence {version ?? ''}</span>
      {state.status === 'ready' ? (
        <>
          <span>{t('updates.isReady', { version: state.version })}</span>
          <button type="button" className="link-button" onClick={() => void installUpdate()}>
            {t('updates.restartToUpdate')}
          </button>
        </>
      ) : (
        <>
          {MESSAGES[state.status] && <span role="status">· {MESSAGES[state.status]}</span>}
          <button
            type="button"
            className="link-button"
            disabled={state.status === 'checking' || state.status === 'installing'}
            onClick={() => void checkForUpdates()}
          >
            {t('updates.checkForUpdates')}
          </button>
        </>
      )}
    </footer>
  )
}

/** Settings > About, desktop app: the version, checking and restarting (ADR 0014). */
export function AboutSection() {
  const { t } = useTranslation()
  const state = useUpdateState()
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    appVersion()
      .then(setVersion)
      .catch(() => setVersion(null))
  }, [])

  return (
    <>
      <h2>{t('updates.about')}</h2>
      <p>Nosilence {version ?? ''}</p>
      {state.status === 'ready' ? (
        <p>
          {t('updates.versionReady', { version: state.version })}{' '}
          <button type="button" onClick={() => void installUpdate()}>
            {t('updates.restartToUpdate')}
          </button>
        </p>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={state.status === 'checking' || state.status === 'installing'}
          onClick={() => void checkForUpdates()}
        >
          {t('updates.checkForUpdates')}
        </button>
      )}
      {MESSAGES[state.status] && <p role="status">{MESSAGES[state.status]}</p>}
    </>
  )
}
