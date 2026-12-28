// SPDX-License-Identifier: AGPL-3.0-only
/** The app's words in English (ADR 0084): the source the others follow. */
import accounts from './accounts'
import api from './api'
import attachments from './attachments'
import auth from './auth'
import automod from './automod'
import common from './common'
import communities from './communities'
import components from './components'
import forward from './forward'
import games from './games'
import gifs from './gifs'
import groups from './groups'
import reminders from './reminders'
import scheduled from './scheduled'
import editHistory from './editHistory'
import webhooks from './webhooks'
import watch from './watch'
import stats from './stats'
import board from './board'
import help from './help'
import welcome from './welcome'
import home from './home'
import inbox from './inbox'
import keys from './keys'
import layout from './layout'
import links from './links'
import media from './media'
import phone from './phone'
import notifications from './notifications'
import presence from './presence'
import reports from './reports'
import saved from './saved'
import search from './search'
import settings from './settings'
import shortcuts from './shortcuts'
import sidebarPins from './sidebarPins'
import social from './social'
import soundboard from './soundboard'
import switcher from './switcher'
import typing from './typing'
import ready from './ready'
import ui from './ui'
import updates from './updates'
import validation from './validation'
import voice from './voice'
import voiceMessages from './voiceMessages'

const en = {
  accounts,
  api,
  attachments,
  auth,
  automod,
  common,
  communities,
  components,
  forward,
  games,
  gifs,
  groups,
  reminders,
  scheduled,
  editHistory,
  webhooks,
  watch,
  stats,
  board,
  help,
  welcome,
  home,
  inbox,
  keys,
  layout,
  links,
  media,
  phone,
  notifications,
  presence,
  ready,
  reports,
  saved,
  search,
  settings,
  shortcuts,
  sidebarPins,
  social,
  soundboard,
  switcher,
  typing,
  ui,
  updates,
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
