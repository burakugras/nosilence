// SPDX-License-Identifier: AGPL-3.0-only
import { Trans, useTranslation } from 'react-i18next'
import { deviceLabel } from './deviceLabel'
import { toast } from '../ui/toasts'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { encode } from 'uqr'
import {
  beginTwoFactorSetup,
  cancelTwoFactorRecovery,
  disableTwoFactor,
  enableTwoFactor,
  listSessions,
  newRecoveryCodes,
  signOutOtherSessions,
  signOutSession,
  twoFactorStatus,
  type Session,
  type TwoFactorSetup,
  type TwoFactorStatus,
} from '../api/accountSecurity'
import { ApiError } from '../api/http'
import { Field, FormMessage } from '../components/Field'
import { formatDate, formatDateTime } from '../ui/dates'
import { useUserEvents } from '../gateway/userLive'
import { seenText } from './seenText'
import { Icon } from '../ui/Icon'
import { useKeptState } from '../data/useKeptState'

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)

/** Settings > Security: two-step verification and signed-in devices (ADR 0058). */
export function SecuritySection() {
  const { t } = useTranslation()
  return (
    <section>
      <h2>{t('accounts.security')}</h2>
      <TwoFactor />
      <Devices />
    </section>
  )
}

type Step =
  | { kind: 'idle' }
  | { kind: 'setup'; setup: TwoFactorSetup }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'confirm'; action: 'disable' | 'codes' }

function TwoFactor() {
  const { t } = useTranslation()
  const [status, setStatus] = useKeptState<TwoFactorStatus>('two-step')
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    twoFactorStatus()
      .then(setStatus)
      .catch((e) => setError(message(e, t('accounts.couldNotLoadTwoStep'))))
  }, [t, setStatus])
  // A request to turn it off started or went, here or on another device (ADR 0062).
  useUserEvents((event, payload) => {
    if (event === 'two_factor_recovery')
      setStatus(
        (s) => s && { ...s, recovery_at: (payload as { recovery_at: string | null }).recovery_at },
      )
  })

  async function cancelRecovery() {
    setBusy(true)
    setError(undefined)
    try {
      setStatus(await cancelTwoFactorRecovery())
    } catch (e) {
      setError(message(e, t('accounts.couldNotCancelTheRequest')))
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    setBusy(true)
    setError(undefined)
    try {
      setStep({ kind: 'setup', setup: await beginTwoFactorSetup() })
    } catch (e) {
      setError(message(e, t('accounts.couldNotStartTheSetup')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="security-block" aria-label={t('accounts.twoStepVerification')} role="group">
      <h3>
        {t('accounts.twoStepVerification')}{' '}
        {status && (
          <span className={status.enabled ? 'security-state on' : 'security-state'}>
            {status.enabled ? t('accounts.on') : t('accounts.off')}
          </span>
        )}
      </h3>
      <p className="muted">{t('accounts.signingInAsksForA')}</p>
      {status?.recovery_at && (
        <div
          className="banner danger-banner inline"
          role="group"
          aria-label={t('accounts.requestToTurnItOff')}
        >
          <p>
            <Trans
              i18nKey="accounts.recoveryWaiting"
              values={{ at: formatDateTime(status.recovery_at) }}
              components={{ strong: <strong /> }}
            />
          </p>
          <button type="button" disabled={busy} onClick={() => void cancelRecovery()}>
            {busy ? t('accounts.cancelling') : t('accounts.cancelTheRequest')}
          </button>
        </div>
      )}
      {step.kind === 'setup' && (
        <SetupForm
          setup={step.setup}
          onCancel={() => setStep({ kind: 'idle' })}
          onEnabled={(next, codes) => {
            setStatus(next)
            setStep({ kind: 'codes', codes })
          }}
        />
      )}
      {step.kind === 'codes' && (
        <RecoveryCodes codes={step.codes} onDone={() => setStep({ kind: 'idle' })} />
      )}
      {step.kind === 'confirm' && (
        <ConfirmWithCode
          action={step.action}
          onCancel={() => setStep({ kind: 'idle' })}
          onDone={(next, codes) => {
            setStatus(next)
            setStep(codes ? { kind: 'codes', codes } : { kind: 'idle' })
          }}
        />
      )}
      {step.kind === 'idle' && status && !status.enabled && (
        <button type="button" disabled={busy} onClick={() => void start()}>
          {busy ? t('accounts.starting') : t('accounts.turnOnTwoStepVerification')}
        </button>
      )}
      {step.kind === 'idle' && status?.enabled && (
        <>
          <p>{t('accounts.recoveryCodesLeft', { count: status.recovery_codes_left })}</p>
          <div className="security-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setStep({ kind: 'confirm', action: 'codes' })}
            >
              {t('accounts.newRecoveryCodes')}
            </button>
            <button
              type="button"
              className="quiet-danger"
              onClick={() => setStep({ kind: 'confirm', action: 'disable' })}
            >
              {t('accounts.turnOff')}
            </button>
          </div>
        </>
      )}
      <FormMessage reserve={false} text={error} />
    </div>
  )
}

function SetupForm({
  setup,
  onCancel,
  onEnabled,
}: {
  setup: TwoFactorSetup
  onCancel: () => void
  onEnabled: (status: TwoFactorStatus, codes: string[]) => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!code.trim()) return setError(t('accounts.enterTheCodeTheApp'))
    setBusy(true)
    setError(undefined)
    try {
      const { recovery_codes, ...status } = await enableTwoFactor(setup.setup, code.trim())
      onEnabled(status, recovery_codes)
    } catch (e) {
      setError(message(e, t('accounts.couldNotTurnItOn')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="security-setup" onSubmit={submit} noValidate>
      <ol className="security-steps">
        <li>{t('accounts.inAnAuthenticatorAppGoogle')}</li>
        <li>{t('accounts.typeThe6DigitCode')}</li>
      </ol>
      <div className="security-qr-row">
        <QrCode text={setup.uri} label={t('accounts.qrCodeForYourAuthenticator')} />
        <div>
          <p className="muted">{t('accounts.cannotScanItTypeThis')}</p>
          <code className="security-key" aria-label={t('accounts.setupKey')}>
            {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
          </code>
        </div>
      </div>
      <Field
        label={t('accounts.codeFromTheApp')}
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={8}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={error}
      />
      <div className="security-actions">
        <button type="submit" disabled={busy}>
          {busy ? t('accounts.checking') : t('accounts.turnOn')}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('accounts.cancel')}
        </button>
      </div>
    </form>
  )
}

/** The QR code as SVG squares (uqr encodes it; nothing is sent anywhere). */
function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 2 })
  const cells: string[] = []
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) cells.push(`M${x} ${y}h1v1h-1z`)
    }),
  )
  return (
    <svg
      className="security-qr"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={cells.join('')} fill="#000" />
    </svg>
  )
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const text = codes.join('\n')

  function download() {
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'nosilence-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="security-codes">
      <p>
        <strong>{t('accounts.saveTheseRecoveryCodes')}</strong> {t('accounts.ifYouLoseYourPhone')}
      </p>
      <ul aria-label={t('accounts.recoveryCodes')}>
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
      <div className="security-actions">
        <button
          type="button"
          className="secondary"
          onClick={() =>
            void navigator.clipboard?.writeText(text).then(
              () => {
                setCopied(true)
                toast(t('accounts.recoveryCodesCopied'))
              },
              () => {},
            )
          }
        >
          {copied ? t('accounts.copied') : t('accounts.copy')}
        </button>
        <button type="button" className="secondary" onClick={download}>
          <Icon name="download" /> {t('accounts.download')}
        </button>
        <button type="button" onClick={onDone}>
          {t('accounts.iSavedThem')}
        </button>
      </div>
    </div>
  )
}

function ConfirmWithCode({
  action,
  onCancel,
  onDone,
}: {
  action: 'disable' | 'codes'
  onCancel: () => void
  onDone: (status: TwoFactorStatus, codes?: string[]) => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!code.trim()) return setError(t('accounts.enterACode'))
    setBusy(true)
    setError(undefined)
    try {
      if (action === 'disable') onDone(await disableTwoFactor(code.trim()))
      else {
        const { recovery_codes, ...status } = await newRecoveryCodes(code.trim())
        onDone(status, recovery_codes)
      }
    } catch (e) {
      setError(message(e, t('accounts.somethingWentWrong')))
      setBusy(false)
    }
  }

  return (
    <form className="security-setup" onSubmit={submit} noValidate>
      <p>
        {action === 'disable'
          ? t('accounts.toTurnTwoStepVerification')
          : t('accounts.newCodesReplaceTheOld')}
      </p>
      <Field
        label={t('accounts.code')}
        autoComplete="one-time-code"
        maxLength={20}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={error}
      />
      <div className="security-actions">
        <button
          type="submit"
          className={action === 'disable' ? 'danger' : undefined}
          disabled={busy}
        >
          {action === 'disable' ? t('accounts.turnOff') : t('accounts.makeNewCodes')}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('accounts.cancel')}
        </button>
      </div>
    </form>
  )
}

function Devices() {
  const { t } = useTranslation()
  const [sessions, setSessions] = useKeptState<Session[]>('devices')
  const [error, setError] = useState<string>()

  const load = useCallback(() => {
    listSessions()
      // This device first, then the most recently used.
      .then((list) => setSessions([...list].sort((a, b) => Number(b.current) - Number(a.current))))
      .catch((e) => setError(message(e, t('accounts.couldNotLoadYourDevices'))))
  }, [t, setSessions])
  useEffect(load, [load])

  async function act(run: () => Promise<unknown>) {
    setError(undefined)
    try {
      await run()
      load()
    } catch (e) {
      setError(message(e, t('accounts.couldNotSignItOut')))
    }
  }

  const others = sessions?.filter((s) => !s.current).length ?? 0

  return (
    <div className="security-block" aria-label={t('accounts.signedInDevices')} role="group">
      <h3>{t('accounts.signedInDevices')}</h3>
      <p className="muted">{t('accounts.whereYourAccountIsSigned')}</p>
      {sessions && (
        <ul className="session-list">
          {sessions.map((s) => (
            <li key={s.id} className="session-row">
              <Icon name={s.device?.startsWith('Nosilence app') ? 'monitor' : 'screen'} />
              <div className="session-text">
                <span className="session-device">
                  {deviceLabel(s.device) ?? t('accounts.unknownDevice')}
                  {s.current && <span className="session-current">{t('accounts.thisDevice')}</span>}
                </span>
                <span className="muted">
                  {t('accounts.signedIn', { value: formatDate(s.signed_in_at) })}
                  {!s.current && seenText(s.last_seen_at) && ` · ${seenText(s.last_seen_at)}`}
                </span>
              </div>
              {!s.current && (
                <button
                  type="button"
                  className="secondary"
                  aria-label={t('accounts.signOutDevice', {
                    device: deviceLabel(s.device) ?? t('accounts.unknownDeviceLower'),
                  })}
                  onClick={() => void act(() => signOutSession(s.id))}
                >
                  {t('accounts.signOut')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {others > 0 && (
        <button type="button" className="secondary" onClick={() => void act(signOutOtherSessions)}>
          {t('accounts.signOutAllOtherDevices')}
        </button>
      )}
      <FormMessage reserve={false} text={error} />
    </div>
  )
}
