import { ArrowRight, Eye } from 'lucide-react'
import { FitText } from '../components/FitText.tsx'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { Button } from '../components/ui.tsx'
import { cx } from '../cx.ts'
import { getCategoryOf, getWord } from '../data/catalog.ts'
import { stepKey, useGame } from '../game-context.ts'
import { joinNames } from '../game/scoring.ts'
import type { SolutionStage } from '../game/types.ts'
import { useStepLock } from '../hooks.ts'
import styles from './Cards.module.css'
import { RoundStatus } from './RoundStatus.tsx'
import { Starter } from './Table.tsx'

/*
 * „Nur Karten“: Die App verteilt die Rollen, geredet und entschieden wird am Tisch.
 * „Nächste Runde“ liegt immer an derselben Stelle, die Auflösung ist freiwillig.
 */

/** Wer als Letztes weitergibt, soll mit einem zweiten Tap nicht gleich die ganze Runde überspringen. */
const NEXT_LOCK_MS = 1200

function NextRound() {
  const { state, startRound } = useGame()
  const locked = useStepLock(stepKey(state), NEXT_LOCK_MS)
  return (
    <Button
      variant="primary"
      wide
      locked={locked}
      icon={<ArrowRight size={22} aria-hidden="true" />}
      onClick={() => startRound('NEXT_ROUND')}
    >
      Nächste Runde
    </Button>
  )
}

function ShowSolution({ to, children }: { to: SolutionStage; children: string }) {
  const { state, dispatch } = useGame()
  const { roundId } = state.round!.deal
  return (
    <Button
      wide
      icon={<Eye size={20} aria-hidden="true" />}
      onClick={() => dispatch({ type: 'SHOW_SOLUTION', roundId, to })}
    >
      {children}
    </Button>
  )
}

export function PlayAtTable({ onMenu }: { onMenu: () => void }) {
  const { state } = useGame()
  const { impostorCount } = state.round!.deal.settings
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before="Alle Karten sind verdeckt"
      heading="Jetzt seid ihr dran"
      actions={
        <>
          <NextRound />
          <ShowSolution to={1}>
            {impostorCount === 1 ? 'Impostor zeigen' : 'Impostoren zeigen'}
          </ShowSolution>
        </>
      }
    >
      <Starter />
    </Screen>
  )
}

export function CardsSolution({ stage, onMenu }: { stage: SolutionStage; onMenu: () => void }) {
  const { state } = useGame()
  const { deal } = state.round!
  const impostors = state.players.filter((player) => deal.impostorIds.includes(player.id))
  const hints = impostors.map((player) => deal.hintByImpostor[player.id] ?? null)
  const single = impostors.length === 1
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      heading={
        stage === 2 ? 'Das Wort war' : single ? 'Der Impostor war' : 'Die Impostoren waren'
      }
      after={stage === 1 && 'Wer mag, darf jetzt noch das Wort raten.'}
      actions={
        <>
          <NextRound />
          {stage === 1 && <ShowSolution to={2}>Wort zeigen</ShowSolution>}
        </>
      }
    >
      {stage === 1 ? (
        <ul className={styles.names}>
          {impostors.map((player) => (
            <li key={player.id} className={cx(styles.paper, 'on-paper')}>
              <FitText max={56} min={26} lines={2} as="span">
                {player.name}
              </FitText>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className={cx(styles.paper, 'on-paper')}>
            <FitText max={64} min={32}>
              {getWord(deal.wordId).word}
            </FitText>
            <p>{getCategoryOf(deal.wordId).label}</p>
          </div>
          <dl className={styles.facts}>
            {single || hints.every((hint) => hint === null) ? (
              <>
                <div>
                  <dt>{single ? 'Impostor' : 'Impostoren'}</dt>
                  <dd className="name">{joinNames(impostors.map((player) => player.name))}</dd>
                </div>
                {hints[0] && (
                  <div>
                    <dt>Tipp</dt>
                    <dd>{hints[0]}</dd>
                  </div>
                )}
              </>
            ) : (
              impostors.map((player, i) => (
                <div key={player.id}>
                  <dt className="name">{player.name}</dt>
                  <dd>{hints[i] ?? 'Ohne Tipp'}</dd>
                </div>
              ))
            )}
          </dl>
        </>
      )}
    </Screen>
  )
}
