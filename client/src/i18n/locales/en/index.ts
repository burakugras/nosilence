// SPDX-License-Identifier: AGPL-3.0-only
/** The app's words in English (ADR 0084): the source the others follow. */
import accounts from './accounts'
import auth from './auth'
import common from './common'
import communities from './communities'
import home from './home'
import inbox from './inbox'
import keys from './keys'
import layout from './layout'
import notifications from './notifications'
import presence from './presence'
import reports from './reports'
import settings from './settings'
import shortcuts from './shortcuts'
import social from './social'
import soundboard from './soundboard'
import switcher from './switcher'
import validation from './validation'
import voice from './voice'
import voiceMessages from './voiceMessages'

const en = {
  accounts,
  auth,
  common,
  communities,
  home,
  inbox,
  keys,
  layout,
  notifications,
  presence,
  reports,
  settings,
  shortcuts,
  social,
  soundboard,
  switcher,
  validation,
  voice,
  voiceMessages,
}
export default en

/** Another language's words: every English key, each a string (plural forms may add keys). */
export type Messages = Words<typeof en>
type Words<T> = { [K in keyof T]: T[K] extends string ? string : Words<T[K]> } & {
  [plural: string]: unknown
}
