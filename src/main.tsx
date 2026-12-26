import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { createBoot } from './boot.ts'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { SESSION_KEY } from './storage/session.ts'

const boot = createBoot(Date.now())

// Beide Schriftdateien sofort laden. Danach braucht das Spiel kein Netz mehr.
void document.fonts?.load('800 16px "Nunito Sans"', 'Aa')
void document.fonts?.load('800 16px "Nunito Sans"', 'łş')

createRoot(document.getElementById('root')!, {
  // React schreibt Fehler sonst in die Konsole. Dort könnten Geheimnisse landen.
  onCaughtError: () => {},
  onUncaughtError: () => {},
}).render(
  <StrictMode>
    <ErrorBoundary onReset={() => boot.session.remove(SESSION_KEY)}>
      <App boot={boot} />
    </ErrorBoundary>
  </StrictMode>,
)
