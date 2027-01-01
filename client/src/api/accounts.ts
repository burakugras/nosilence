// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
import { clearSessionToken, desktopGoogleSignIn, isDesktop, saveSessionToken } from '../platform'
import { newSalt, passwordKeys } from '../keys/passwordKeys'
import { ApiError, request } from './http'
import { loginSalt } from './keys'
import { rememberNames } from '../communities/names'
import { currentLanguage } from '../i18n'

export type User = {
  id: string
  email: string
  display_name: string
  /** The salt the login key is derived with (ADR 0029); null without a password. */
  key_salt?: string | null
  /** Unique, chosen once after signing up (ADR 0015); null until then. */
  username?: string | null
  /** Set while the username was changed in the last week: when it may change again. */
  username_changeable_at?: string | null
  /** Who may send friend requests. */
  friend_requests_from?: 'everyone' | 'communities'
  /** Whether people in shared communities may start a conversation. */
  community_members_can_message?: boolean
  /** The account's language (ADR 0084); null until chosen, when the device's is used. */
  locale?: string | null
} & Partial<Profile>

/** Status the user chose (ADR 0017); "idle" is never chosen, the app reports it. */
export type StatusChoice = 'online' | 'dnd' | 'invisible'

/** Profile picture and status, as the server keeps them. */
export type Profile = {
  /** Version of the profile picture, or null for none (the initial is shown). */
  avatar: number | null
  /** The pattern and colour chosen (ADR 0160), or null for the ones the id gives. */
  look: string | null
  /** A few words about themselves, on their card (ADR 0160). */
  bio: string | null
  status: StatusChoice
  status_text: string | null
  status_expires_at: string | null
}

export type Registration = {
  email: string
  display_name: string
  password: string
  age_confirmed: boolean
}

/**
 * Signs up. The password never leaves the device: a login key derived from it
 * with a new salt goes instead (ADR 0029).
 */
export async function register({ password, ...data }: Registration) {
  const key_salt = await newSalt()
  const { login } = await passwordKeys(password, key_salt)
  return request<{ status: string }>('/api/accounts', {
    method: 'POST',
    // The language the sign-up was made in, for the account's emails (ADR 0084).
    body: { ...data, password: login, key_salt, locale: currentLanguage() },
  })
}

/** Whose sign-up a confirmation link finishes, and the salt of its password (ADR 0212). */
export type Confirmation = { email: string; key_salt: string }

export const checkConfirmation = (token: string) =>
  request<Confirmation>('/api/accounts/confirm/check', { method: 'POST', body: { token } })

/**
 * Confirms the address with the password chosen at sign-up (ADR 0212). The
 * click alone is not enough: the account may be someone else's making.
 */
export async function confirmEmail(token: string, password: string, salt: string) {
  const { login } = await passwordKeys(password, salt)
  return request<{ status: string }>('/api/accounts/confirm', {
    method: 'POST',
    body: { token, password: login },
  })
}

export const resendConfirmation = (email: string) =>
  request<{ status: string }>('/api/accounts/confirm/resend', { method: 'POST', body: { email } })

export const requestPasswordReset = (email: string) =>
  request<{ status: string }>('/api/accounts/password-reset', { method: 'POST', body: { email } })

/** A new password from the reset email, as a login key with a new salt. */
export async function resetPassword(token: string, password: string) {
  const key_salt = await newSalt()
  const { login } = await passwordKeys(password, key_salt)
  return request<{ status: string }>('/api/accounts/password-reset/confirm', {
    method: 'POST',
    body: { token, password: login, key_salt },
  })
}

/**
 * A new password from Settings (ADR 0107): both passwords go as login keys,
 * the current one with the account's salt, the new one with a new salt. Other
 * devices are signed out. The new vault key comes back for resealing the
 * keys on this device.
 */
export async function changePassword(salt: string, current: string, next: string) {
  const key_salt = await newSalt()
  const [old, fresh] = await Promise.all([
    passwordKeys(current, salt),
    passwordKeys(next, key_salt),
  ])
  const reply = await request<{ signed_out: number }>('/api/account/password', {
    method: 'PUT',
    body: { current_password: old.login, password: fresh.login, key_salt },
  })
  return { signedOut: reply.signed_out, key_salt, vaultKey: fresh.vaultKey }
}

/** Whether a reset link still works, checked when its page opens (ADR 0107). */
export const checkPasswordReset = (token: string) =>
  request<{ status: string }>('/api/accounts/password-reset/check', {
    method: 'POST',
    body: { token },
  })

/**
 * With two-step verification on, signing in stops before the session (ADR
 * 0058). The desktop app holds the ticket for the second step; a web page has
 * it in an HttpOnly cookie, so `ticket` is absent there.
 */
/**
 * The second step of signing in (ADR 0058). `recovery_at`: a request to turn
 * two-step verification off waits until then, or is ready (ADR 0062).
 */
export type TwoFactorTicket = { ticket?: string; recovery_at?: string | null }

type SignInReply =
  | { user: User; token?: string }
  | { two_factor: true; ticket?: string; recovery_at?: string | null }

/**
 * Signs in with the login key derived from the password (ADR 0029). Returns
 * the vault key too, which opens the account's keys on this device. The
 * desktop app gets its session token back and stores it. With two-step
 * verification on, `twoFactor` comes back instead of `user`.
 */
export async function signIn(email: string, password: string) {
  const salt = await loginSalt(email)
  const { login, vaultKey } = await passwordKeys(password, salt)
  const reply = await request<SignInReply>('/api/session', {
    method: 'POST',
    body: { email, password: login },
  })
  if ('two_factor' in reply)
    return {
      twoFactor: { ticket: reply.ticket, recovery_at: reply.recovery_at },
      vaultKey,
      salt,
    }
  if (reply.token) await saveSessionToken(reply.token)
  return { user: reply.user, vaultKey, salt }
}

/** The second step: an authenticator code or a recovery code (ADR 0058). */
export async function verifyTwoFactor(code: string, { ticket }: TwoFactorTicket) {
  const { user, token } = await request<{ user: User; token?: string }>('/api/session/two-factor', {
    method: 'POST',
    body: ticket ? { code, ticket } : { code },
  })
  if (token) await saveSessionToken(token)
  return user
}

/**
 * Lost the authenticator and the recovery codes (ADR 0062): emails a link
 * that starts the wait, or tells that a request already waits.
 */
export const requestTwoFactorRecovery = ({ ticket }: TwoFactorTicket) =>
  request<{ status: 'sent' } | { status: 'waiting'; recovery_at: string }>(
    '/api/session/two-factor/recovery',
    { method: 'POST', body: ticket ? { ticket } : {} },
  )

/** After the wait: two-step verification goes off, other devices are signed out, this one signs in. */
export async function finishTwoFactorRecovery({ ticket }: TwoFactorTicket) {
  const { user, token } = await request<{ user: User; token?: string }>(
    '/api/session/two-factor/recover',
    { method: 'POST', body: ticket ? { ticket } : {} },
  )
  if (token) await saveSessionToken(token)
  return user
}

/** The emailed link that starts the wait; returns when it can be finished. */
export const confirmTwoFactorRecovery = (token: string) =>
  request<{ recovery_at: string }>('/api/two-factor-recovery/confirm', {
    method: 'POST',
    body: { token },
  })

/** The emailed link that cancels a waiting request. */
export const cancelTwoFactorRecoveryByLink = (token: string) =>
  request<void>('/api/two-factor-recovery/cancel', { method: 'POST', body: { token } })

export async function signOut() {
  try {
    await request<void>('/api/session', { method: 'DELETE' })
  } finally {
    if (isDesktop) await clearSessionToken()
  }
}

const GOOGLE_ERRORS: Record<string, string> = {
  // The user pressed Cancel: nothing to report.
  cancelled: '',
  get google_denied() {
    return t('api.googleCancelled')
  },
  get google_email() {
    return t('api.googleNoEmail')
  },
  get timeout() {
    return t('api.googleTimeout')
  },
}

export type DesktopGoogleOutcome =
  | { user: User }
  /** Two-step verification is on: the code comes next (ADR 0058). */
  | { twoFactor: TwoFactorTicket }
  /** A first-time Google user: the app shows the sign-up form, then calls `complete`. */
  | {
      signup: PendingGoogleSignup
      complete: (displayName: string, adult: boolean) => Promise<User>
    }

/**
 * Desktop app: Google in the system browser, then a one-time code for a session,
 * or for a new account the sign-up form inside the app (ADR 0014).
 */
export async function desktopGoogle(): Promise<DesktopGoogleOutcome> {
  const result = await desktopGoogleSignIn()
  if ('error' in result)
    throw new ApiError(GOOGLE_ERRORS[result.error] ?? t('api.googleSignInFailedPlease'), 0)
  const reply = await request<
    | { user: User; token: string }
    | { signup: PendingGoogleSignup }
    | { two_factor: true; ticket: string; recovery_at?: string | null }
  >('/api/auth/desktop/exchange', { method: 'POST', body: result })
  if ('two_factor' in reply)
    return { twoFactor: { ticket: reply.ticket, recovery_at: reply.recovery_at } }
  if ('signup' in reply) {
    return {
      signup: reply.signup,
      complete: async (display_name, age_confirmed) => {
        const { user, token } = await request<{ user: User; token: string }>(
          '/api/auth/desktop/complete-signup',
          { method: 'POST', body: { ...result, display_name, age_confirmed } },
        )
        await saveSessionToken(token)
        return user
      },
    }
  }
  await saveSessionToken(reply.token)
  return { user: reply.user }
}

/** The signed-in user, or null when there is no valid session. */
export async function currentUser(fetchFn?: typeof fetch): Promise<User | null> {
  try {
    const { user } = await request<{ user: User }>('/api/me', { fetchFn })
    rememberNames([user])
    return user
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

/** Which sign-in providers the server has configured. */
export const providers = () => request<{ google: boolean }>('/api/auth/providers')

/** Full-page navigation: Google sign-in cannot run inside a fetch call. */
export const GOOGLE_SIGN_IN_URL = '/api/auth/google'

export type PendingGoogleSignup = { email: string; name: string | null }

export const pendingGoogleSignup = () => request<PendingGoogleSignup>('/api/auth/google/signup')

export const completeGoogleSignup = async (display_name: string, age_confirmed: boolean) =>
  (
    await request<{ user: User }>('/api/auth/google/signup', {
      method: 'POST',
      body: { display_name, age_confirmed },
    })
  ).user
