// SPDX-License-Identifier: AGPL-3.0-only
import type { Messages } from '../en'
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
  auth,
  communities,
  common,
  home,
  inbox,
  layout,
  notifications,
  presence,
  settings,
  social,
  switcher,
  validation,
} satisfies Messages
