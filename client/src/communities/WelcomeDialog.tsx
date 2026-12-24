// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { finishOnboarding, type Channel } from '../api/communities'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Icon } from '../ui/Icon'
import { Dialog } from '../ui/Modal'
import { channelIcon } from './channelIcon'
import { useCommunity } from './communityContext'

/**
 * The welcome screen (ADR 0125): a new member reads the community's welcome
 * and rules, accepts them, then picks the channels they want; the others are
 * muted for them. Closing it leaves them reading only while there are rules.
 */
export function WelcomeDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { community, channels, reload } = useCommunity()
  const rules = community.rules ?? []
  const [step, setStep] = useState<'rules' | 'channels'>('rules')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  function toggle(id: string) {
    setSkipped((now) => {
      const next = new Set(now)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function finish() {
    setBusy(true)
    setError(undefined)
    try {
      await finishOnboarding(community.id, [...skipped])
      reload()
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('welcome.couldNotFinish'))
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={t('welcome.title', { name: community.name })}
      onClose={onClose}
      first=".welcome-next"
      className="welcome-dialog"
    >
      {step === 'rules' ? (
        <div className="welcome-step">
          {community.welcome && <p className="welcome-text">{community.welcome}</p>}
          {rules.length > 0 && (
            <>
              <h3>{t('welcome.rules')}</h3>
              <ol className="welcome-rules">
                {rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ol>
              <p className="muted">{t('welcome.rulesHint')}</p>
            </>
          )}
          <div className="dialog-actions">
            <button type="button" className="welcome-next" onClick={() => setStep('channels')}>
              {rules.length > 0 ? t('welcome.accept') : t('welcome.continue')}
            </button>
          </div>
        </div>
      ) : (
        <div className="welcome-step">
          <h3>{t('welcome.pickChannels')}</h3>
          <p className="muted">{t('welcome.pickHint')}</p>
          <ul className="welcome-channels">
            {channels.map((c: Channel) => (
              <li key={c.id}>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={!skipped.has(c.id)}
                    onChange={() => toggle(c.id)}
                  />
                  <Icon name={channelIcon(c)} />
                  <span>{c.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <FormMessage text={error} />
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setStep('rules')}>
              {t('welcome.back')}
            </button>
            <button
              type="button"
              className="welcome-next"
              // The step's own first button: the one before it is gone.
              autoFocus
              disabled={busy}
              onClick={() => void finish()}
            >
              {t('welcome.finish')}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
