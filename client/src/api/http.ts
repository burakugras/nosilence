// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage, t } from '../i18n'
import { apiOrigin, isDesktop, sessionToken } from '../platform'
import { looksIn, rememberLooks } from '../ui/looks'

/** Field name → messages, as returned by the server for invalid input. */
export type FieldErrors = Record<string, string[] | string>

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: FieldErrors
  /** Seconds to wait before trying again (429 responses carry `Retry-After`). */
  readonly retryAfter?: number
  /** What kind of refusal, when the server says (`"slow_mode"`, ADR 0053). */
  readonly code?: string
  /** A 429's reason without its "try again in …" (the app shows a live countdown). */
  readonly reason?: string

  constructor(
    message: string,
    status: number,
    fieldErrors: FieldErrors = {},
    retryAfter?: number,
    code?: string,
    reason?: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.retryAfter = retryAfter
    this.code = code
    this.reason = reason
  }

  /** First message for a field, or undefined. */
  field(name: string): string | undefined {
    const value = this.fieldErrors[name]
    return Array.isArray(value) ? value[0] : value
  }
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  fetchFn?: typeof fetch
  /** Let the request finish even if the page is closing. */
  keepalive?: boolean
}

/**
 * A file from our own API (a profile picture), sent with the same credentials
 * as `request`. Null when it is missing or not allowed.
 */
export async function fetchBlob(path: string, fetchFn: typeof fetch = fetch): Promise<Blob | null> {
  const token = await sessionToken()
  try {
    const response = await fetchFn(apiOrigin + path, {
      credentials: isDesktop ? 'omit' : 'same-origin',
      headers: token ? { authorization: `Bearer ${token}` } : {},
    })
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

/**
 * JSON request to our own API. On the web the session lives in an HttpOnly
 * cookie that the browser sends by itself (same origin); this code never sees
 * it. The desktop app sends its stored token as a bearer header instead.
 */
/** Posts JSON and returns the answer's bytes and type (a picture), or null. */
export async function postForBlob(path: string, body: unknown): Promise<Blob | null> {
  const token = await sessionToken()
  try {
    const response = await fetch(apiOrigin + path, {
      method: 'POST',
      credentials: isDesktop ? 'omit' : 'same-origin',
      headers: {
        'content-type': 'application/json',
        // The server answers in the app's language (ADR 0084).
        'accept-language': currentLanguage(),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, fetchFn = fetch, keepalive } = options
  const token = await sessionToken()
  let response: Response
  try {
    response = await fetchFn(apiOrigin + path, {
      method,
      keepalive,
      credentials: isDesktop ? 'omit' : 'same-origin',
      headers: {
        accept: 'application/json',
        'accept-language': currentLanguage(),
        // The server refuses state-changing requests that are not JSON (CSRF protection).
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(t('api.couldNotConnect'), 0)
  }

  if (response.status === 204) return undefined as T

  const data = (await response.json().catch(() => ({}))) as {
    error?: string
    errors?: FieldErrors
    code?: string
    reason?: string
  } & T

  if (!response.ok) {
    const message =
      data.error ??
      (data.errors
        ? t('api.pleaseCheckTheForm')
        : t('api.serverError', { status: response.status }))
    const retryAfter = Number(response.headers.get('retry-after')) || undefined
    throw new ApiError(
      message,
      response.status,
      data.errors ?? {},
      retryAfter,
      data.code,
      data.reason,
    )
  }
  // The people in it, with the pattern and colour they chose (ADR 0160).
  rememberLooks(looksIn(data))
  return data
}
