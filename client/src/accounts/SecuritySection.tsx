// SPDX-License-Identifier: AGPL-3.0-only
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

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)

/** Settings > Security: two-step verification and signed-in devices (ADR 0058). */
export function SecuritySection() {
  return (
    <section>
      <h2>Security</h2>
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
  const [status, setStatus] = useState<TwoFactorStatus>()
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    twoFactorStatus()
      .then(setStatus)
      .catch((e) => setError(message(e, 'Could not load two-step verification.')))
  }, [])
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
      setError(message(e, 'Could not cancel the request.'))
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
      setError(message(e, 'Could not start the setup.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="security-block" aria-label="Two-step verification" role="group">
      <h3>
        Two-step verification{' '}
        {status && (
          <span className={status.enabled ? 'security-state on' : 'security-state'}>
            {status.enabled ? 'On' : 'Off'}
          </span>
        )}
      </h3>
      <p className="muted">
        Signing in asks for a code from an authenticator app on your phone too, so a stolen password
        alone cannot open your account.
      </p>
      {status?.recovery_at && (
        <div
          className="banner danger-banner inline"
          role="group"
          aria-label="Request to turn it off"
        >
          <p>
            Someone signed in with your password (or Google) and asked to turn two-step verification
            off, saying the authenticator was lost. It can be finished after{' '}
            <strong>{formatDateTime(status.recovery_at)}</strong>. If it was not you, cancel it and
            change your password.
          </p>
          <button type="button" disabled={busy} onClick={() => void cancelRecovery()}>
            {busy ? 'Cancelling…' : 'Cancel the request'}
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
          {busy ? 'Starting…' : 'Turn on two-step verification'}
        </button>
      )}
      {step.kind === 'idle' && status?.enabled && (
        <>
          <p>
            {status.recovery_codes_left === 1
              ? '1 recovery code left.'
              : `${status.recovery_codes_left} recovery codes left.`}
          </p>
          <div className="security-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setStep({ kind: 'confirm', action: 'codes' })}
            >
              New recovery codes
            </button>
            <button
              type="button"
              className="quiet-danger"
              onClick={() => setStep({ kind: 'confirm', action: 'disable' })}
            >
              Turn off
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
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!code.trim()) return setError('Enter the code the app shows.')
    setBusy(true)
    setError(undefined)
    try {
      const { recovery_codes, ...status } = await enableTwoFactor(setup.setup, code.trim())
      onEnabled(status, recovery_codes)
    } catch (e) {
      setError(message(e, 'Could not turn it on.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="security-setup" onSubmit={submit} noValidate>
      <ol className="security-steps">
        <li>
          In an authenticator app (Google Authenticator, Microsoft Authenticator, Aegis, 2FAS…), add
          an account and scan this code.
        </li>
        <li>Type the 6-digit code the app shows for Nosilence.</li>
      </ol>
      <div className="security-qr-row">
        <QrCode text={setup.uri} label="QR code for your authenticator app" />
        <div>
          <p className="muted">Cannot scan it? Type this key instead:</p>
          <code className="security-key" aria-label="Setup key">
            {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
          </code>
        </div>
      </div>
      <Field
        label="Code from the app"
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={8}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={error}
      />
      <div className="security-actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Turn on'}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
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
        <strong>Save these recovery codes.</strong> If you lose your phone, each one signs you in
        once. They are shown only now.
      </p>
      <ul aria-label="Recovery codes">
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
                toast('Recovery codes copied')
              },
              () => {},
            )
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="secondary" onClick={download}>
          <Icon name="download" /> Download
        </button>
        <button type="button" onClick={onDone}>
          I saved them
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
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!code.trim()) return setError('Enter a code.')
    setBusy(true)
    setError(undefined)
    try {
      if (action === 'disable') onDone(await disableTwoFactor(code.trim()))
      else {
        const { recovery_codes, ...status } = await newRecoveryCodes(code.trim())
        onDone(status, recovery_codes)
      }
    } catch (e) {
      setError(message(e, 'Something went wrong.'))
      setBusy(false)
    }
  }

  return (
    <form className="security-setup" onSubmit={submit} noValidate>
      <p>
        {action === 'disable'
          ? 'To turn two-step verification off, type a code from your app or a recovery code.'
          : 'New codes replace the old ones. Type a code from your app or a recovery code.'}
      </p>
      <Field
        label="Code"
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
          {action === 'disable' ? 'Turn off' : 'Make new codes'}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Devices() {
  const [sessions, setSessions] = useState<Session[]>()
  const [error, setError] = useState<string>()

  const load = useCallback(() => {
    listSessions()
      // This device first, then the most recently used.
      .then((list) => setSessions([...list].sort((a, b) => Number(b.current) - Number(a.current))))
      .catch((e) => setError(message(e, 'Could not load your devices.')))
  }, [])
  useEffect(load, [load])

  async function act(run: () => Promise<unknown>) {
    setError(undefined)
    try {
      await run()
      load()
    } catch (e) {
      setError(message(e, 'Could not sign it out.'))
    }
  }

  const others = sessions?.filter((s) => !s.current).length ?? 0

  return (
    <div className="security-block" aria-label="Signed-in devices" role="group">
      <h3>Signed-in devices</h3>
      <p className="muted">
        Where your account is signed in now. Sign out any device you do not recognize.
      </p>
      {sessions && (
        <ul className="session-list">
          {sessions.map((s) => (
            <li key={s.id} className="session-row">
              <Icon name={s.device?.startsWith('Nosilence app') ? 'monitor' : 'screen'} />
              <div className="session-text">
                <span className="session-device">
                  {s.device ?? 'Unknown device'}
                  {s.current && <span className="session-current">This device</span>}
                </span>
                <span className="muted">
                  Signed in {formatDate(s.signed_in_at)}
                  {!s.current && seenText(s.last_seen_at) && ` · ${seenText(s.last_seen_at)}`}
                </span>
              </div>
              {!s.current && (
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Sign out ${s.device ?? 'unknown device'}`}
                  onClick={() => void act(() => signOutSession(s.id))}
                >
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {others > 0 && (
        <button type="button" className="secondary" onClick={() => void act(signOutOtherSessions)}>
          Sign out all other devices
        </button>
      )}
      <FormMessage reserve={false} text={error} />
    </div>
  )
}
