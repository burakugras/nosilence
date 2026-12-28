// SPDX-License-Identifier: AGPL-3.0-only
import type { Messages } from '../en'
import api from './api'
import ui from './ui'
import components from './components'
import links from './links'
import media from './media'
import phone from './phone'
import typing from './typing'
import ready from './ready'
import search from './search'
import attachments from './attachments'
import saved from './saved'
import forward from './forward'
import automod from './automod'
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
import updates from './updates'
import shortcuts from './shortcuts'
import reports from './reports'
import keys from './keys'
import accounts from './accounts'
import soundboard from './soundboard'
import voiceMessages from './voiceMessages'
import voice from './voice'
import communities from './communities'
import notifications from './notifications'
import switcher from './switcher'
import inbox from './inbox'
import sidebarPins from './sidebarPins'
import social from './social'
import home from './home'
import layout from './layout'
import presence from './presence'
import auth from './auth'
import common from './common'
import settings from './settings'
import validation from './validation'

export default {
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
} satisfies Messages
