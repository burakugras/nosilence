// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'

const CODES = ['google', 'google_denied', 'google_email'] as const
type Code = (typeof CODES)[number]

/** Message for the ?error= value the server adds after a failed Google sign-in. */
export const googleErrorMessage = (code: string | null) =>
  code && CODES.includes(code as Code) ? t(`auth.google.${code as Code}`) : undefined
