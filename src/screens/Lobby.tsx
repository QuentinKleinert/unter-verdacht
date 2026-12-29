import { BookOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Wordmark } from '../components/Wordmark.tsx'
import { Button, Notice } from '../components/ui.tsx'
import { useGame } from '../game-context.ts'
import { createId } from '../game/draw.ts'
import { checkName, cleanName, explainNameProblem } from '../game/names.ts'
import { isCardsOnly } from '../game/reducer.ts'
import { describeLength, LONG_WAIT_FROM, setupProblem } from '../game/setup.ts'
import { PlayerList } from './PlayerList.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import styles from './Lobby.module.css'

export function Lobby({
  onStart,
  onEraseData,
  restoreFailed,
  returning,
}: {
  onStart: () => void
  onEraseData: () => void
  restoreFailed: boolean
  /** Nach einer Partie geht der Fokus auf die Überschrift, beim ersten Laden nicht. */
  returning: boolean
}) {
  const { state, dispatch, openRules } = useGame()
  const [pending, setPending] = useState('')
  const [tried, setTried] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const { players, settings, usedWordIds } = state
  const problem = setupProblem(players, settings)

  useEffect(() => {
    if (!returning) return
    window.scrollTo(0, 0)
    root.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [returning])

  const start = () => {
    // Ein noch nicht bestätigter Name im Eingabefeld gehört mit an den Tisch.
    if (cleanName(pending) !== '') {
      const issue = checkName(
        pending,
        players.map((player) => player.name),
      )
      if (issue) {
        setTried(explainNameProblem(issue, pending))
        return
      }
      const next = [...players, { id: createId('p'), name: cleanName(pending) }]
      dispatch({ type: 'SET_PLAYERS', players: next })
      setPending('')
      setTried(null)
      return
    }
    if (problem) {
      setTried(problem)
      return
    }
    onStart()
  }

  const count = settings.impostorCount
  const summary = `${players.length} Personen · ${count} ${count === 1 ? 'Impostor' : 'Impostoren'} · ${isCardsOnly(settings) ? 'Nur Karten' : describeLength(settings.roundLimit)}`

  return (
    <div className={styles.lobby} ref={root}>
      <header className={styles.header}>
        <Wordmark />
        <span className="visually-hidden">Unter Verdacht!</span>
        <Button icon={<BookOpen size={20} aria-hidden="true" />} onClick={openRules}>
          So geht’s
        </Button>
      </header>

      {restoreFailed && (
        <Notice tone="warning">
          Der letzte Spielstand ließ sich nicht wiederherstellen. Ihr könnt hier neu beginnen.
        </Notice>
      )}

      <main className={styles.columns}>
        <div className={styles.column}>
          <PlayerList pending={pending} onPending={setPending} />
          {players.length >= LONG_WAIT_FROM && (
            <Notice>
              Mit {players.length} Personen dauert das Herumgeben länger. Plant pro Runde etwas Zeit ein.
            </Notice>
          )}
        </div>
        <section className={styles.column} aria-labelledby="regeln-titel">
          <SettingsPanel scope="lobby" onEraseData={onEraseData} />
          {usedWordIds.length > 0 && (
            <div className={styles.used}>
              <p>
                {usedWordIds.length === 1
                  ? '1 Wort habt ihr schon gespielt. Es kommt'
                  : `${usedWordIds.length} Wörter habt ihr schon gespielt. Sie kommen`}{' '}
                nicht noch einmal.
              </p>
              <Button variant="quiet" onClick={() => dispatch({ type: 'FORGET_WORDS' })}>
                Ganz neue Partie mit allen Wörtern
              </Button>
            </div>
          )}
        </section>
      </main>

      <footer className={styles.start}>
        <Button variant="primary" wide aria-disabled={problem !== null} onClick={start}>
          Spiel starten
        </Button>
        <p role="status" data-problem={(problem ?? tried) !== null || undefined}>
          {problem ?? tried ?? summary}
        </p>
      </footer>
    </div>
  )
}
