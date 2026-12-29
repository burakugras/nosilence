// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first code to run (ADR 0187), and little of it: it asks for the words and
 * for the page at this address while the app itself (start.tsx) is still on
 * its way, so that they come together and not one after another.
 */
// The app's fonts (ADR 0055), bundled: no request leaves for them.
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/bricolage-grotesque/600.css'
import '@fontsource/bricolage-grotesque/700.css'
import '@fontsource/bricolage-grotesque/800.css'
// Headings in Cyrillic letters, which Bricolage lacks (ADR 0167).
import '@fontsource/golos-text/600.css'
import '@fontsource/golos-text/700.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/700.css'
import './index.css'
import './phone.css'
import { startingLanguage, wordsOf } from './i18n/words'
import { fetchPageOf } from './pages'
import { loadCode } from './loadCode'
import { startTheme } from './themeNow'

// Dark or light before the first paint (ADR 0016, 0188).
startTheme()
wordsOf(startingLanguage()).catch(() => undefined)
fetchPageOf(window.location.pathname)
void loadCode(() => import('./start'))
