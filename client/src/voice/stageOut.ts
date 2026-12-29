// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The small stage outside the app (ADR 0166): an empty window over other
 * programs that this page fills itself. The player, the call and its keys
 * stay in the one page; the window is only another place for the stage.
 */
import {
  canOpenStageWindow,
  closeStageWindow,
  onWindowAway,
  openStageWindow,
  type StageWindowPlace,
} from '../platform'
import { addStreamSlot } from './screenShare'
import { getVoiceSettings } from './settings'

const KEY = 'nosilence.stage-out'
const USUAL: StageWindowPlace = { width: 400, height: 225 }
/** Between two things on the stage the window waits this long for the next. */
const EMPTY_MS = 1500

export const canMoveOut = canOpenStageWindow

let out: { win: Window; leave: () => void } | undefined
let opening = false
/** The app is minimised or in the tray (desktop only). */
let away = false
/** The window opened because the app went away, not by the button (ADR 0181). */
let byItself = false

function lastPlace(): StageWindowPlace {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StageWindowPlace>
    const { width, height, left, top } = kept
    if (![width, height].every((n) => Number.isFinite(n) && n! >= 100)) return USUAL
    return Number.isFinite(left) && Number.isFinite(top)
      ? { width: width!, height: height!, left, top }
      : { width: width!, height: height! }
  } catch {
    return USUAL
  }
}

let kept = ''
function keepPlace(win: Window) {
  if (win.closed || !win.innerWidth) return
  const place = {
    width: win.innerWidth,
    height: win.innerHeight,
    left: win.screenX,
    top: win.screenY,
  }
  const now = JSON.stringify(place)
  if (now === kept) return
  kept = now
  try {
    localStorage.setItem(KEY, now)
  } catch {
    // Not stored: it opens at its usual size next time.
  }
}

/** The app's look in the other window, following it when it changes. */
function dress(doc: Document) {
  for (const el of document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')) {
    const copy = doc.importNode(el, true)
    if (el instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = el.href
    doc.head.append(copy)
  }
  doc.title = 'Nosilence'
  const from = document.documentElement
  const to = doc.documentElement
  const follow = () => {
    for (const name of Object.keys(to.dataset)) delete to.dataset[name]
    Object.assign(to.dataset, from.dataset)
    to.lang = from.lang
    to.style.cssText = from.style.cssText
  }
  follow()
  const observer = new MutationObserver(follow)
  observer.observe(from, { attributes: true })
  return () => observer.disconnect()
}

/** Opens the window and moves the stage into it. In a browser, call it from a click. */
export async function moveStageOut() {
  if (out || opening) return
  opening = true
  byItself = false
  const win = await openStageWindow(lastPlace()).catch(() => null)
  opening = false
  if (!win) return
  const undress = dress(win.document)
  const el = win.document.createElement('div')
  el.className = 'stage-out'
  win.document.body.append(el)
  const release = addStreamSlot(el, 'outside')
  const watch = window.setInterval(() => (win.closed ? leave() : keepPlace(win)), 1000)
  // However it ends (our button, Alt+F4, the system), the stage comes back in.
  const leave = () => {
    if (out?.win !== win) return
    out = undefined
    window.clearInterval(watch)
    win.removeEventListener('pagehide', leave)
    keepPlace(win)
    undress()
    release()
  }
  win.addEventListener('pagehide', leave)
  out = { win, leave }
  closeWhenEmpty()
}

/** Closes the window; what it showed goes on in the app. `show`: and the app comes forward. */
export function bringStageIn(show = false) {
  if (!out) return
  const { win, leave } = out
  leave()
  closeStageWindow(win, show)
}

/**
 * Desktop app (ADR 0181, a setting): while the app is out of sight, what is on
 * its stage goes on in the window; the app coming back takes it in again. A
 * window the user opened by its button stays as it is.
 */
export function followTheApp() {
  return onWindowAway(async (now) => {
    away = now
    if (!now) {
      if (byItself) bringStageIn()
      return
    }
    if (out || opening || !shown || staying || !getVoiceSettings().stageByItself) return
    const opened = moveStageOut()
    byItself = true
    await opened
    // The app was back before the window was there.
    if (!away && byItself) bringStageIn()
  })
}

/** What is on the stage cannot be outside: it goes on in the app. */
export function keepStageIn() {
  // The app stays where it is if the user did not ask for the window.
  bringStageIn(!byItself)
}

let shown = 0
/** Of these, the ones that never leave the app (YouTube). */
let staying = 0
let timer: number | undefined

function closeWhenEmpty() {
  window.clearTimeout(timer)
  if (!shown && out) timer = window.setTimeout(() => !shown && bringStageIn(), EMPTY_MS)
}

/** Something is on the stage, until the returned function is called. */
export function holdStage(stays = false) {
  shown++
  if (stays) staying++
  return () => {
    shown--
    if (stays) staying--
    closeWhenEmpty()
  }
}
