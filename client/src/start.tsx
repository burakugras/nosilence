// SPDX-License-Identifier: AGPL-3.0-only
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { ConfirmHost } from './ui/Modal'
import { PartGuard } from './ui/Guard'
import { startColumns } from './layout/columns'
import { startPhone } from './ui/phone'
import { startTheme } from './theme'
import { startLanguage } from './i18n'
import { readyPageOf } from './parts'
import { fetchTheRest } from './ui/later'

// Dark or light before the first paint (ADR 0016).
startTheme()
startColumns()
startPhone()
readyPageOf(window.location.pathname)
// The start first; then what may be opened next (ADR 0187).
setTimeout(() => void fetchTheRest(), 3000)

// The words in the chosen language before the first paint too (ADR 0084).
void startLanguage().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {/* The last resort: what no closer guard kept to itself (ADR 0183). */}
      <PartGuard whole>
        <App />
      </PartGuard>
      <ConfirmHost />
    </StrictMode>,
  ),
)
