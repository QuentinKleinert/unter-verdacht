import { ArrowRight, ChevronDown, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { Confetti } from '../components/Confetti.tsx'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { cx } from '../cx.ts'
import { Button } from '../components/ui.tsx'
import { getWord } from '../data/catalog.ts'
import { useGame } from '../game-context.ts'
import { isCardsOnly, isGameOver } from '../game/reducer.ts'
import {
  explainDelta,
  explainWinner,
  highlights,
  joinNames,
  standings,
  tallyVotes,
  teamScore,
  winnerTitle,
  type DeltaReason,
} from '../game/scoring.ts'
import type { RoundResult } from '../game/types.ts'
import { RoundStatus } from './RoundStatus.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import styles from './Results.module.css'

const describeReasons = (reasons: DeltaReason[]) =>
  reasons.length === 0
    ? 'keine Punkte'
    : reasons.map(({ points, label }) => `+${points} ${label}`).join(' · ')

export function RoundResultScreen() {
  const { state, dispatch, startRound } = useGame()
  const [ending, setEnding] = useState(false)
  const round = state.round!
  const { deal, ballots } = round
  const result = state.results.at(-1)!
  const over = isGameOver(state)
  const { tiedIds } = tallyVotes(
    state.players.map((player) => player.id),
    ballots,
    deal.impostorIds.length,
  )
  const reasons = explainWinner(state.players, deal.impostorIds, { ...result, tiedIds })
  const leave = () => dispatch({ type: 'LEAVE_RESULT', roundId: deal.roundId })

  return (
    <Screen
      topbar={
        <PublicBar>
          <RoundStatus />
        </PublicBar>
      }
      heading={`${winnerTitle(result.winner, deal.impostorIds.length)}!`}
      headingClass={cx(styles.winner, result.winner === 'crew' ? styles.crewWin : styles.impostorWin)}
      after={
        <>
          {reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
          <p>
            Gesucht war <strong>{getWord(deal.wordId).word}</strong>.
          </p>
        </>
      }
      actions={
        over ? (
          <Button
            variant="primary"
            wide
            icon={<ArrowRight size={22} aria-hidden="true" />}
            onClick={leave}
          >
            Zum Endstand
          </Button>
        ) : (
          <>
            <Button
              variant="primary"
              wide
              icon={<ArrowRight size={22} aria-hidden="true" />}
              onClick={() => startRound('NEXT_ROUND')}
            >
              Nächste Runde
            </Button>
            <div className={styles.pair}>
              <Button wide onClick={leave}>
                Zwischenstand
              </Button>
              {deal.settings.roundLimit === null && (
                <Button wide onClick={() => setEnding(true)}>
                  Partie beenden
                </Button>
              )}
            </div>
          </>
        )
      }
    >
      {deal.settings.scoring ? (
        <ul className={styles.deltas} aria-label="Punkte dieser Runde">
          {state.players.map((player) => (
            <li key={player.id}>
              <span>
                <strong className="name">{player.name}</strong>
                <span className={styles.reason}>{describeReasons(explainDelta(player.id, result))}</span>
              </span>
              <span className={cx(styles.delta, 'tabular')} data-zero={result.delta[player.id] === 0 || undefined}>
                +{result.delta[player.id]}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <TeamScore />
      )}
      {ending && <EndDialog onCancel={() => setEnding(false)} reason="ended" />}
    </Screen>
  )
}

function TeamScore() {
  const { state } = useGame()
  const score = teamScore(state.results)
  return (
    <p className={cx(styles.team, 'tabular')}>
      <span>
        Crew <strong>{score.crew}</strong>
      </span>
      <span aria-hidden="true">·</span>
      <span>
        Impostoren <strong>{score.impostors}</strong>
      </span>
    </p>
  )
}

function EndDialog({ onCancel, reason }: { onCancel: () => void; reason: 'ended' | 'group' }) {
  const { state, dispatch } = useGame()
  const played = state.results.length
  return (
    <ConfirmDialog
      title={reason === 'group' ? 'Partie abschließen?' : 'Partie jetzt beenden?'}
      cancelLabel="Weiterspielen"
      confirmLabel={reason === 'group' ? 'Abschließen und Gruppe ändern' : 'Partie beenden'}
      onCancel={onCancel}
      onConfirm={() => dispatch({ type: 'END_GAME', reason })}
    >
      <p>
        {played === 1 ? 'Die gespielte Runde' : `Alle ${played} gespielten Runden`}{' '}
        {played === 1 ? 'zählt' : 'zählen'} für den Endstand.
        {reason === 'group' && ' Die nächste Partie beginnt danach wieder bei null.'}
      </p>
    </ConfirmDialog>
  )
}

/** Rangliste mit Rundenzuwachs und aufklappbarer Erklärung je Person. */
function Ranking({ showDelta }: { showDelta: boolean }) {
  const { state } = useGame()
  const { players, results } = state
  return (
    <ol className={cx(styles.ranking, 'on-paper')}>
      {standings(players, results).map(({ player, total, rank, lastDelta }) => (
        <li key={player.id} data-first={(rank === 1 && total > 0) || undefined}>
          <details>
            <summary>
              <span className={cx(styles.rank, 'tabular')}>
                <span className="visually-hidden">Platz </span>
                {rank}
              </span>
              <span className={cx(styles.rankName, 'name')}>{player.name}</span>
              {showDelta && <span className={cx(styles.rankDelta, 'tabular')}>+{lastDelta}</span>}
              <span className={cx(styles.total, 'tabular')}>
                {total}
                <span className="visually-hidden"> Punkte</span>
              </span>
              <ChevronDown size={20} aria-hidden="true" />
            </summary>
            <ul className={styles.history}>
              {results.map((result, i) => (
                <li key={result.roundId}>
                  <span>Runde {i + 1}</span>
                  <span>{describeReasons(explainDelta(player.id, result))}</span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  )
}

export function BetweenRounds() {
  const { state, startRound } = useGame()
  const [ending, setEnding] = useState<'ended' | 'group' | null>(null)
  const { settings, results } = state
  const next = results.length + 1
  return (
    <Screen
      width="wide"
      topbar={
        <PublicBar>
          {results.length} {results.length === 1 ? 'Spielrunde' : 'Spielrunden'} gespielt
          {settings.roundLimit !== null && ` von ${settings.roundLimit}`}
        </PublicBar>
      }
      heading="Zwischenstand"
      actions={
        <Button
          variant="primary"
          wide
          className={styles.capped}
          icon={<ArrowRight size={22} aria-hidden="true" />}
          onClick={() => startRound('NEXT_ROUND')}
        >
          Nächste Runde
        </Button>
      }
    >
      <div className={styles.columns}>
        <section className={styles.column}>
          {settings.scoring && <Ranking showDelta />}
          <TeamScore />
        </section>
        <section className={styles.column}>
          <h2 className={styles.sub}>Regeln ab Runde {next}</h2>
          <SettingsPanel scope="between" />
          <div className={styles.ends}>
            <Button wide onClick={() => setEnding('group')}>
              Partie abschließen und Gruppe ändern
            </Button>
            <Button variant="danger" wide onClick={() => setEnding('ended')}>
              Partie jetzt beenden
            </Button>
          </div>
        </section>
      </div>
      {ending && <EndDialog onCancel={() => setEnding(null)} reason={ending} />}
    </Screen>
  )
}

export function RoundVoided() {
  const { state, dispatch, startRound } = useGame()
  const played = state.results.length
  const cardsOnly = isCardsOnly(state.settings)
  return (
    <Screen
      topbar={
        <PublicBar>
          <RoundStatus />
        </PublicBar>
      }
      before={`Spielrunde ${played + 1}`}
      heading="Diese Runde zählt nicht"
      after={`${cardsOnly ? '' : 'Alle Punkte bleiben unverändert. '}Das alte Wort kommt nicht noch einmal. Rollen und Startperson werden neu gezogen.`}
      actions={
        <>
          <Button variant="primary" wide onClick={() => startRound('NEXT_ROUND')}>
            Ersatzrunde starten
          </Button>
          <Button wide onClick={() => dispatch({ type: 'END_GAME', reason: 'ended' })}>
            {played === 0 || cardsOnly ? 'Zur Lobby' : 'Partie beenden'}
          </Button>
        </>
      }
    />
  )
}

function finalHeading(results: RoundResult[], winners: string[], scoring: boolean): string {
  const { crew, impostors } = teamScore(results)
  if (scoring && winners.length > 0) {
    if (winners.length > 3) return `${winners.length} Personen teilen sich den Sieg`
    return winners.length === 1
      ? `${winners[0]} gewinnt die Partie!`
      : `${joinNames(winners)} teilen sich den Sieg!`
  }
  if (crew === impostors) return 'Crew und Impostoren liegen gleichauf'
  return crew > impostors ? 'Die Crew hat die Nase vorn!' : 'Die Impostoren haben die Nase vorn!'
}

export function Final() {
  const { state, dispatch, startRound } = useGame()
  const { phase, players, results, settings } = state
  const table = standings(players, results)
  const winners = table.filter((row) => row.rank === 1 && row.total > 0).map((row) => row.player.name)
  const changeGroup = phase.name === 'FINAL' && phase.reason === 'group'
  const extras = highlights(players, results)

  const rematch = (
    <Button
      key="rematch"
      variant={changeGroup ? 'secondary' : 'primary'}
      wide
      className={styles.capped}
      icon={<RotateCcw size={20} aria-hidden="true" />}
      onClick={() => startRound('REMATCH')}
    >
      Revanche mit derselben Gruppe
    </Button>
  )
  const lobby = (
    <Button
      key="lobby"
      variant={changeGroup ? 'primary' : 'secondary'}
      wide
      className={styles.capped}
      onClick={() => dispatch({ type: 'TO_LOBBY' })}
    >
      {changeGroup ? 'Gruppe ändern' : 'Zur Lobby'}
    </Button>
  )

  return (
    <Screen
      topbar={<PublicBar>Endstand</PublicBar>}
      before={`Nach ${results.length} ${results.length === 1 ? 'Spielrunde' : 'Spielrunden'}`}
      heading={finalHeading(results, settings.scoring ? winners : [], settings.scoring)}
      headingClass={styles.finalTitle}
      actions={changeGroup ? [lobby, rematch] : [rematch, lobby]}
    >
      <Confetti />
      {settings.scoring && <Ranking showDelta={false} />}
      <TeamScore />
      {extras.length > 0 && (
        <dl className={styles.extras}>
          {extras.map(({ label, names, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="name">
                {joinNames(names)} <span className="nowrap">({value})</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Screen>
  )
}
