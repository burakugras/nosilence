// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one place that knows whether we run in a browser or in the desktop app
 * (Tauri). Everything desktop-only goes through here, so the rest of the client
 * stays the same on both, and another shell (macOS later) only needs this file.
 */

/** Tauri injects this into its WebView. */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/**
 * Where the API lives. On the web it is the same origin as the page (''); the
 * desktop build has the server URL built in (`VITE_API_ORIGIN`).
 */
export const apiOrigin: string = import.meta.env.VITE_API_ORIGIN ?? ''

/** URL of the real-time gateway. */
export const socketUrl = apiOrigin ? apiOrigin.replace(/^http/, 'ws') + '/socket' : '/socket'

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(command, args)
}

let token: Promise<string | null> | undefined

/**
 * The desktop app's session token, kept in the operating system's credential
 * store (Windows Credential Manager). On the web the session is an HttpOnly
 * cookie that JavaScript never sees, so this is null.
 */
export function sessionToken(): Promise<string | null> {
  if (!isDesktop) return Promise.resolve(null)
  token ??= invoke<string | null>('load_token').catch(() => null)
  return token
}

export async function saveSessionToken(value: string) {
  token = Promise.resolve(value)
  await invoke('store_token', { token: value })
}

export async function clearSessionToken() {
  token = Promise.resolve(null)
  await invoke('clear_token').catch(() => undefined)
}

const quitHandlers = new Set<() => Promise<unknown>>()
let quitListener: Promise<unknown> | undefined

/**
 * Desktop app: runs `handler` before the app quits from the tray (for example to
 * leave a call cleanly). Returns a function that removes it. No-op on the web,
 * where the browser handles closing tabs.
 */
export function beforeQuit(handler: () => Promise<unknown>): () => void {
  if (!isDesktop) return () => {}
  quitHandlers.add(handler)
  quitListener ??= import('@tauri-apps/api/event').then(({ listen }) =>
    listen('quit-requested', async () => {
      await runQuitHandlers()
      await invoke('quit_now')
    }),
  )
  return () => {
    quitHandlers.delete(handler)
  }
}

const runQuitHandlers = () => Promise.allSettled([...quitHandlers].map((h) => h()))

/**
 * Desktop app (ADR 0129): a call rings. The taskbar button flashes without
 * taking the focus, the window comes back from the tray minimised, and the
 * tray's tooltip says `text`. `null` ends it. No-op on the web.
 */
export async function setWindowRinging(text: string | null) {
  if (!isDesktop) return
  await invoke('call_ringing', { text }).catch(() => undefined)
}

/** The desktop app's version (null on the web). */
export async function appVersion(): Promise<string | null> {
  if (!isDesktop) return null
  const { getVersion } = await import('@tauri-apps/api/app')
  return getVersion()
}

export type DownloadedUpdate = {
  version: string
  /** Leaves any call cleanly, installs the update and starts the new version. */
  install: () => Promise<void>
}

/**
 * Desktop app: looks for a newer version on GitHub Releases and downloads it
 * (ADR 0014). The updater only accepts a package signed with our key, so a
 * tampered download is refused. Null when there is none (or on the web).
 */
export async function downloadUpdate(): Promise<DownloadedUpdate | null> {
  if (!isDesktop) return null
  const { check } = await import('@tauri-apps/plugin-updater')
  const update = await check()
  if (!update) return null
  await update.download()
  return {
    version: update.version,
    install: async () => {
      await runQuitHandlers()
      // On Windows the installer takes over here and starts the new version.
      await update.install()
      const { relaunch } = await import('@tauri-apps/plugin-process')
      await relaunch()
    },
  }
}

export type DesktopGoogleResult = { code: string; verifier: string } | { error: string }

/**
 * Google sign-in for the desktop app: opens the system browser and waits for
 * the server to send it back to a loopback address (RFC 8252, with PKCE).
 */
export const desktopGoogleSignIn = () =>
  invoke<DesktopGoogleResult>('google_sign_in', { apiOrigin })

/** Stops waiting for the browser (the user closed it); the sign-in ends as "cancelled". */
export const cancelDesktopGoogleSignIn = () =>
  invoke('cancel_google_sign_in').catch(() => undefined)

/**
 * Desktop push-to-talk: the app polls only these keys (Windows key state, no
 * keyboard hook) and tells us when they are all held or one is released, also
 * while another app is in front (ADR 0013). Returns a function that stops it.
 */
export function desktopPushToTalk(keys: string[], onChange: (down: boolean) => void): () => void {
  let stopped = false
  let down = false
  let unlisten: (() => void) | undefined
  void import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen<boolean>('push-to-talk', (event) => {
        if (stopped || event.payload === down) return
        down = event.payload
        onChange(down)
      }),
    )
    .then((stop) => {
      if (stopped) stop()
      else unlisten = stop
    })
  void invoke('set_push_to_talk', { keys }).catch(() => undefined)
  return () => {
    stopped = true
    unlisten?.()
    void invoke('set_push_to_talk', { keys: [] }).catch(() => undefined)
    if (down) onChange(false)
  }
}

/** Web: whether this browser may show notifications ("unsupported" without the API). */
export function webNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isDesktop || typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission
}

/** Web: asks the browser for permission (only after the user's click). */
export async function askWebNotificationPermission(): Promise<boolean> {
  if (webNotificationPermission() === 'unsupported') return false
  return (await Notification.requestPermission()) === 'granted'
}

/**
 * Opens a link from a message (ADR 0035) outside the app: the system browser on
 * the desktop, a new tab on the web, without giving the page a way back to ours.
 */
export function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return
  if (isDesktop) void invoke('open_link', { url }).catch(() => undefined)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

/**
 * A notification. Desktop: a Windows notification (asks for permission the
 * first time). Web: a browser notification if the user allowed them; clicking
 * it brings the tab forward and runs `onClick` (ADR 0018).
 */
export async function showNotification(title: string, body: string, onClick?: () => void) {
  if (!isDesktop) {
    if (webNotificationPermission() !== 'granted') return
    const n = new Notification(title, { body })
    n.onclick = () => {
      window.focus()
      onClick?.()
      n.close()
    }
    return
  }
  const { isPermissionGranted, requestPermission, sendNotification } =
    await import('@tauri-apps/plugin-notification')
  const allowed = (await isPermissionGranted()) || (await requestPermission()) === 'granted'
  if (allowed) sendNotification({ title, body })
}

/** The link followed last, until the app closes. */
const FOLLOWED = 'nosilence.followedLink'

/**
 * Desktop app: calls `handler` with every nosilence:// link that opened the app
 * or reached it while running (ADR 0018). Returns a stop function.
 */
export function onDeepLink(handler: (url: string) => void): () => void {
  if (!isDesktop) return () => {}
  let stopped = false
  let unlisten: (() => void) | undefined
  void import('@tauri-apps/plugin-deep-link').then(async ({ getCurrent, onOpenUrl }) => {
    const first = (await getCurrent().catch(() => null)) ?? []
    // The link that started the app stays the "current" one: when the page
    // starts anew (signing out does that) it has been followed already, and the
    // next person must not land on it (ADR 0207).
    const follow = (urls: string[]) => {
      sessionStorage.setItem(FOLLOWED, urls.join(' '))
      urls.forEach((url) => handler(url))
    }
    if (!stopped && first.length > 0 && sessionStorage.getItem(FOLLOWED) !== first.join(' '))
      follow(first)
    const stop = await onOpenUrl(follow)
    if (stopped) stop()
    else unlisten = stop
  })
  return () => {
    stopped = true
    unlisten?.()
  }
}

/** The game Steam is running now, if any (ADR 0117). */
export const desktopSteamGame = () => invoke<string | null>('steam_game')

/** Programs with a window open now: file name and title (ADR 0117). Never sent anywhere. */
export const desktopWindowPrograms = () =>
  invoke<{ exe: string; title: string }[]>('window_programs')

/** Link previews on the desktop (ADR 0041): the app fetches the page itself. */
export const desktopPreviewPage = (url: string) =>
  invoke<{ url: string; html: string }>('preview_page', { url })

/** A preview's picture fetched by the desktop app: its type and bytes (Base64). */
export const desktopPreviewImage = (url: string) =>
  invoke<{ type: string; data: string }>('preview_image', { url })

/** Where the stage's window was, and how large (CSS pixels). */
export type StageWindowPlace = { width: number; height: number; left?: number; top?: number }

type PictureInPicture = {
  requestWindow(size: { width: number; height: number }): Promise<Window>
}
const pictureInPicture = () =>
  (window as { documentPictureInPicture?: PictureInPicture }).documentPictureInPicture

/**
 * Whether an empty window over other programs can be opened (ADR 0166): our
 * own in the desktop app, the browser's in Chrome and Edge.
 */
export const canOpenStageWindow = () => isDesktop || !!pictureInPicture()

/** Opens it; in a browser it needs a click. The page may reach into it: both have one origin. */
export async function openStageWindow(place: StageWindowPlace): Promise<Window | null> {
  if (!isDesktop) {
    const { width, height } = place
    return (await pictureInPicture()?.requestWindow({ width, height })) ?? null
  }
  const features = Object.entries(place).map(([k, v]) => `${k}=${Math.round(v)}`)
  return window.open('about:blank', 'stage', ['popup', ...features].join(','))
}

/**
 * Desktop app: `true` when the app's window is minimised or goes to the tray,
 * `false` when it is back (ADR 0181). Returns a stop function.
 */
export function onWindowAway(handler: (away: boolean) => void): () => void {
  if (!isDesktop) return () => {}
  let stopped = false
  let unlisten: (() => void) | undefined
  void import('@tauri-apps/api/event')
    .then(({ listen }) => listen<boolean>('window-away', (e) => !stopped && handler(e.payload)))
    .then((stop) => {
      if (stopped) stop()
      else unlisten = stop
    })
  return () => {
    stopped = true
    unlisten?.()
  }
}

/** `show`: the app's own window comes forward, also from the tray. */
export function closeStageWindow(win: Window, show: boolean) {
  if (isDesktop) return void invoke('close_stage', { show }).catch(() => undefined)
  win.close()
  if (show) window.focus()
}

/** Desktop app: the stage's window follows the pointer until it is let go. */
export const dragStageWindow = () => void invoke('drag_stage').catch(() => undefined)

/** Desktop app: moves the stage's window, or changes its size, by pixels. */
export const shiftStageWindow = (x: number, y: number, resize: boolean) =>
  void invoke('shift_stage', { x, y, resize }).catch(() => undefined)
