// SPDX-License-Identifier: AGPL-3.0-only
import { askAgainForTests } from './api/again'
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach } from 'vitest'
import { forgetDrafts } from './communities/drafts'
import { forgetBios } from './social/bios'
import { forgetLooks } from './ui/looks'
import { forgetKept } from './data/memoryCache'
import { forgetSettingsSections } from './settings/settingsDialog'
import { ConfirmHost } from './ui/Modal'
import { dropQuestion } from './ui/confirm'
// The app's words (ADR 0084): English in every test.
import i18n from './i18n'
import en from './i18n/locales/en'

i18n.addResourceBundle('en', 'translation', en)

// The app's confirm dialog (ADR 0097), as main.tsx mounts it (not in the
// node environment, which has no page).
beforeEach(() => {
  if (typeof document !== 'undefined') render(createElement(ConfirmHost))
})

afterEach(() => {
  dropQuestion()
  cleanup()
  // A kept invite (ADR 0077) must not open in the next test.
  sessionStorage.clear()
  // Screens kept in memory (ADR 0080) start empty in every test.
  forgetKept()
  forgetDrafts()
  forgetBios()
  forgetLooks()
  // Settings open where a test left them only within that test (ADR 0103).
  forgetSettingsSections()
})

// No server here: a question without an answer is not asked again.
askAgainForTests([])
