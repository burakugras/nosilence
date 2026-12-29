import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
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
import App from './App.tsx'
import { ConfirmHost } from './ui/Modal'
import { PartGuard } from './ui/Guard'
import { startColumns } from './layout/columns'
import { startPhone } from './ui/phone'
import { startTheme } from './theme'
import { startLanguage } from './i18n'

// Dark or light before the first paint (ADR 0016).
startTheme()
startColumns()
startPhone()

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
