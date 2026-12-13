// SPDX-License-Identifier: AGPL-3.0-only
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { forgetKept } from './data/memoryCache'
// The app's words (ADR 0084): English in every test.
import './i18n'

afterEach(() => {
  cleanup()
  // A kept invite (ADR 0077) must not open in the next test.
  sessionStorage.clear()
  // Screens kept in memory (ADR 0080) start empty in every test.
  forgetKept()
})
