// SPDX-License-Identifier: AGPL-3.0-only
/** The app's words in English (ADR 0084): the source the others follow. */
import auth from './auth'
import common from './common'
import home from './home'
import layout from './layout'
import presence from './presence'
import settings from './settings'
import validation from './validation'

const en = { auth, common, home, layout, presence, settings, validation }
export default en

/** Another language's words: every English key, each a string (plural forms may add keys). */
export type Messages = Words<typeof en>
type Words<T> = { [K in keyof T]: T[K] extends string ? string : Words<T[K]> } & {
  [plural: string]: unknown
}
