// SPDX-License-Identifier: AGPL-3.0-only
import type { Messages } from '../en'
import auth from './auth'
import common from './common'
import settings from './settings'
import validation from './validation'

export default { auth, common, settings, validation } satisfies Messages
