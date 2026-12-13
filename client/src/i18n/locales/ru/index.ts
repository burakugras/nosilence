// SPDX-License-Identifier: AGPL-3.0-only
import type { Messages } from '../en'
import home from './home'
import layout from './layout'
import presence from './presence'
import auth from './auth'
import common from './common'
import settings from './settings'
import validation from './validation'

export default { auth, common, home, layout, presence, settings, validation } satisfies Messages
