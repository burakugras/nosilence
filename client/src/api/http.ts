// SPDX-License-Identifier: AGPL-3.0-only
import { noteServerTime } from '../data/clock'
import { currentLanguage, t } from '../i18n'
import { apiOrigin, isDesktop, sessionToken } from '../platform'
import { looksIn, rememberLooks } from '../ui/looks'
import { askAgainAfter } from './again'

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

/**
 * No answer in this time is no connection (ADR 0185): the screen says so and
 * offers another try, instead of waiting for ever.
 */
const TIMEOUT_MS = 30_000

/**
 * Whether the server refused: it is there, and said no (not found, not
 * allowed). Anything else says nothing about what was asked for (ADR 0185).
 */
export const isRefusal = (e: unknown) =>
  e instanceof ApiError && e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  fetchFn?: typeof fetch
  /** A change that happens once however often it is asked for (ADR 0196): asked again, as reading is. */
  once?: boolean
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

/** The JSON in `text`; nothing at all is an empty answer, undefined is no JSON. */
function parsed(text: string): unknown {
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * JSON request to our own API. On the web the session lives in an HttpOnly
 * cookie that the browser sends by itself (same origin); this code never sees
 * it. The desktop app sends its stored token as a bearer header instead.
 *
 * Reading asks again, so a server that starts anew for a moment is not
 * noticed. Changing something does not, for it may have happened, unless the
 * server can tell that it is the same change (`once`).
 */
export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const reading = !options.method || options.method === 'GET'
  for (const wait of reading || options.once ? askAgainAfter() : []) {
    const asked = Date.now()
    try {
      return await requestOnce<T>(path, options)
    } catch (e) {
      const down = e instanceof ApiError && (e.status === 0 || e.status >= 500)
      // One that ran out of time has waited long enough.
      if (!down || Date.now() - asked > TIMEOUT_MS / 2) throw e
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return requestOnce<T>(path, options)
}

async function requestOnce<T>(path: string, options: Options): Promise<T> {
  const { method = 'GET', body, fetchFn = fetch, keepalive } = options
  const token = await sessionToken()
  const asked = Date.now()
  let response: Response
  try {
    response = await fetchFn(apiOrigin + path, {
      method,
      keepalive,
      signal: AbortSignal.timeout(TIMEOUT_MS),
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

  noteServerTime(response.headers?.get('date') ?? null, asked)

  if (response.status === 204) return undefined as T

  const answer = parsed(await response.text().catch(() => '?'))
  // Fine, but not ours: a network's own page, or an answer cut off. As an
  // empty answer it would look like "you have nothing" (ADR 0185).
  if (response.ok && (typeof answer !== 'object' || answer === null))
    throw new ApiError(t('api.couldNotConnect'), 0)

  const data = (answer ?? {}) as {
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
