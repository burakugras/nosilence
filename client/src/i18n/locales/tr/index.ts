// SPDX-License-Identifier: AGPL-3.0-only
import type { Messages } from '../en'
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
} satisfies Messages
