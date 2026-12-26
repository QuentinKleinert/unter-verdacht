import { Component, type ReactNode } from 'react'
import { Button } from './ui.tsx'
import styles from './ErrorBoundary.module.css'

/** Letztes Netz gegen einen weißen Bildschirm. Zeigt nie Einzelheiten des Fehlers. */
export class ErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { failed: boolean }
> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className={styles.screen}>
        <h1>Da ist etwas durcheinandergeraten</h1>
        <p>Lade die Seite neu. Eure Partie macht an der letzten sicheren Stelle weiter.</p>
        <Button variant="primary" wide onClick={() => window.location.reload()}>
          Neu laden
        </Button>
        <Button
          wide
          onClick={() => {
            this.props.onReset()
            window.location.reload()
          }}
        >
          Partie verwerfen und zur Lobby
        </Button>
      </main>
    )
  }
}
