// SPDX-License-Identifier: AGPL-3.0-only
//
// Mirrors the server rules (Nosilence.Accounts.User, Nosilence.Voice) so users get
// instant feedback. The server stays the authority and checks everything again.
// The words are in the user's language (ADR 0084).
import { t } from './i18n'

export type Errors = Record<string, string>

export const MIN_PASSWORD = 12
export const MAX_NAME = 32
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
// Control characters and invisible formatting characters such as right-to-left overrides.
const INVISIBLE = /[\p{Cc}\p{Cf}]/u

const length = (s: string) => [...s].length

export function emailError(email: string): string | undefined {
  const value = email.trim()
  if (value === '') return t('validation.enterEmail')
  if (value.length > 160 || !EMAIL_PATTERN.test(value)) return t('validation.validEmail')
  return undefined
}

export function passwordError(password: string): string | undefined {
  if (length(password) < MIN_PASSWORD) return t('validation.passwordMin', { count: MIN_PASSWORD })
  if (length(password) > 256) return t('validation.passwordLong')
  return undefined
}

/** Trimmed, non-empty, at most `max` characters, no invisible characters. */
export function nameError(name: string, max: number): string | undefined {
  const value = name.trim()
  if (value === '') return t('validation.enterName')
  if (length(value) > max) return t('validation.nameLong')
  if (INVISIBLE.test(value)) return t('validation.nameInvalid')
  return undefined
}

export const displayNameError = (name: string) => nameError(name, MAX_NAME)

/** Voice channel capacity: a whole number from 2 to the server's maximum (8 for now). */
export function capacityError(value: string, max = 8): string | undefined {
  const n = Number(value)
  return Number.isInteger(n) && n >= 2 && n <= max ? undefined : t('validation.capacity', { max })
}

/** Keeps only the fields that have an error. */
export const MAX_MESSAGE = 2000

export function messageError(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed) return t('validation.writeMessage')
  if (trimmed.length > MAX_MESSAGE) return t('validation.messageLong', { max: MAX_MESSAGE })
}

export function collect(checks: Record<string, string | undefined>): Errors {
  return Object.fromEntries(
    Object.entries(checks).filter((entry): entry is [string, string] => entry[1] !== undefined),
  )
}

export const usernameRules = () => t('validation.usernameRules')

/** The same rules as the server (ADR 0015); case does not matter. */
export function usernameError(value: string): string | undefined {
  const name = value.trim().toLowerCase()
  if (name.length < 3 || name.length > 32) return t('validation.usernameLength')
  if (!/^[a-z0-9_.]+$/.test(name)) return t('validation.usernameChars')
  if (name.startsWith('.') || name.endsWith('.') || name.includes('..'))
    return t('validation.usernameDots')
}
