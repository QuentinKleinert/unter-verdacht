import { ChevronDown, Equal, Target } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { FitText } from '../components/FitText.tsx'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { cx } from '../cx.ts'
import { Button } from '../components/ui.tsx'
import { getCategoryOf, getWord } from '../data/catalog.ts'
import { stepKey, useGame } from '../game-context.ts'
import { isAccepted, matchesWord } from '../game/answers.ts'
import { evaluateRound, joinNames, winnerTitle } from '../game/scoring.ts'
import type { ActiveRound, GameState, Player, RevealStage } from '../game/types.ts'
import { RoundStatus } from './RoundStatus.tsx'
import styles from './Reveal.module.css'

const steps: { stage: RevealStage; short: string }[] = [
  { stage: 1, short: 'Stimmen' },
  { stage: 2, short: 'Rollen' },
  { stage: 3, short: 'Wort' },
]

function evaluate(state: GameState, round: ActiveRound) {
  return evaluateRound({
    playerIds: state.players.map((player) => player.id),
    impostorIds: round.deal.impostorIds,
    word: getWord(round.deal.wordId),
    ballots: round.ballots,
    overrides: round.overrides,
    scoring: round.deal.settings.scoring,
  })
}

export function RevealReady({ onMenu }: { onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before="Alle Stimmen sind drin"
      heading="Gerät in die Mitte legen"
      after="Schaut jetzt gemeinsam auf den Bildschirm. Ihr deckt Schritt für Schritt auf."
      actions={
        <Button
          variant="primary"
          wide
          onClick={() => dispatch({ type: 'REVEAL_NEXT', roundId, to: 1 })}
        >
          Stimmen zeigen
        </Button>
      }
    >
      <div className={styles.pile} aria-hidden="true">
        {state.players.slice(0, 7).map((player, i) => (
          <span key={player.id} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
    </Screen>
  )
}

export function Reveal({ onMenu }: { onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const { phase } = state
  const reached = phase.name === 'REVEAL' ? phase.stage : 1
  // Bereits geöffnete Schritte dürfen wieder angesehen werden.
  const [back, setBack] = useState<{ from: RevealStage; to: RevealStage } | null>(null)
  const view = back && back.from === reached ? back.to : reached
  const step = `${stepKey(state)}:${view}`
  const round = state.round!
  const { roundId } = round.deal
  const evaluation = evaluate(state, round)

  const next = {
    1: { label: 'Rollen aufdecken', run: () => dispatch({ type: 'REVEAL_NEXT', roundId, to: 2 }) },
    2: {
      label: 'Wort und Versuche zeigen',
      run: () => dispatch({ type: 'REVEAL_NEXT', roundId, to: 3 }),
    },
    3: { label: 'Ergebnis bestätigen', run: () => dispatch({ type: 'CONFIRM_SCORE', roundId }) },
  } as const

  const heading = {
    1: 'Wer wurde verdächtigt?',
    2: 'Wer war Impostor?',
    3: 'Das gesuchte Wort',
  }[view]

  return (
    <Screen
      step={step}
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      heading={heading}
      actions={
        view === reached ? (
          <Button variant="primary" wide onClick={() => next[reached].run()}>
            {next[reached].label}
          </Button>
        ) : (
          <Button wide onClick={() => setBack(null)}>
            Zurück zu „{steps[reached - 1]!.short}“
          </Button>
        )
      }
    >
      {reached > 1 && (
        <nav aria-label="Aufgedeckte Schritte" className={styles.steps}>
          {steps
            .filter(({ stage }) => stage <= reached)
            .map(({ stage, short }) => (
              <button
                key={stage}
                type="button"
                aria-current={stage === view ? 'step' : undefined}
                onClick={() => setBack({ from: reached, to: stage })}
              >
                {short}
              </button>
            ))}
        </nav>
      )}
      {view === 1 && <Votes evaluation={evaluation} players={state.players} />}
      {view === 2 && <Roles evaluation={evaluation} round={round} players={state.players} />}
      {view === 3 && <Solution round={round} players={state.players} evaluation={evaluation} />}
    </Screen>
  )
}

type Evaluated = ReturnType<typeof evaluate>

export function Votes({ evaluation, players }: { evaluation: Evaluated; players: Player[] }) {
  const { votes, accusedIds, tiedIds } = evaluation
  const max = Math.max(1, ...Object.values(votes))
  // Stabile Sortierung: gleiche Stimmenzahl bleibt in Sitzreihenfolge.
  const rows = [...players].sort((a, b) => votes[b.id]! - votes[a.id]!)
  return (
    <>
      <ol className={styles.bars}>
        {rows.map((player, i) => {
          const count = votes[player.id]!
          const accused = accusedIds.includes(player.id)
          const tied = tiedIds.includes(player.id)
          return (
            <li key={player.id} data-accused={accused || undefined}>
              <span className={cx(styles.barName, 'name')}>{player.name}</span>
              <span className={cx(styles.barCount, 'tabular')}>
                {count}
                <span className="visually-hidden">{count === 1 ? ' Stimme' : ' Stimmen'}</span>
              </span>
              <span className={styles.barTrack} aria-hidden="true">
                <span
                  style={
                    { '--share': count / max, '--delay': `${Math.min(i, 8) * 50}ms` } as CSSProperties
                  }
                />
              </span>
              {accused && (
                <span className={styles.tag} data-tone="accused">
                  <Target size={16} aria-hidden="true" /> Eindeutig verdächtigt
                </span>
              )}
              {tied && (
                <span className={styles.tag}>
                  <Equal size={16} aria-hidden="true" /> Gleichstand
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {accusedIds.length === 0 && (
        <p className={styles.remark}>Bei diesem Gleichstand ist niemand eindeutig verdächtigt.</p>
      )}
    </>
  )
}

function Roles({
  evaluation,
  round,
  players,
}: {
  evaluation: Evaluated
  round: ActiveRound
  players: Player[]
}) {
  const impostors = players.filter((player) => round.deal.impostorIds.includes(player.id))
  const crew = players.filter((player) => !round.deal.impostorIds.includes(player.id))
  return (
    <>
      <ul className={styles.impostors}>
        {impostors.map((player) => {
          const caught = evaluation.caughtIds.includes(player.id)
          return (
            <li key={player.id} className="on-paper">
              <span className={styles.roleSmall}>Impostor</span>
              <FitText max={44} min={24} as="span">
                {player.name}
              </FitText>
              <span className={styles.verdict} data-caught={caught || undefined}>
                {caught ? 'Enttarnt' : 'Unentdeckt'}
              </span>
            </li>
          )
        })}
      </ul>
      <section className={styles.crew}>
        <h2>Zur Crew gehörten</h2>
        <ul>
          {crew.map((player) => (
            <li key={player.id} className="name">
              {player.name}
            </li>
          ))}
        </ul>
      </section>
      <p className={styles.remark}>Noch ist nichts entschieden. Es zählt auch der Lösungsversuch.</p>
    </>
  )
}

function Solution({
  round,
  players,
  evaluation,
}: {
  round: ActiveRound
  players: Player[]
  evaluation: Evaluated
}) {
  const { dispatch } = useGame()
  const { deal, ballots, overrides } = round
  const { roundId } = deal
  const word = getWord(deal.wordId)
  const impostors = players.filter((player) => deal.impostorIds.includes(player.id))
  const crew = players.filter((player) => !deal.impostorIds.includes(player.id))
  const ballotOf = (id: string) => ballots.find((ballot) => ballot.voterId === id)!
  const nameOf = (id: string) => players.find((player) => player.id === id)!.name

  return (
    <>
      <div className={cx(styles.word, 'on-paper')}>
        <FitText max={64} min={32}>
          {word.word}
        </FitText>
        <p>{getCategoryOf(deal.wordId).label}</p>
      </div>

      <ul className={styles.attempts}>
        {impostors.map((player) => {
          const ballot = ballotOf(player.id)
          const accepted = isAccepted(ballot, word, overrides[player.id])
          const suggestion = matchesWord(ballot.text, word)
          const hint = deal.hintByImpostor[player.id]
          return (
            <li key={player.id}>
              <p className={styles.attemptWho}>
                <strong className="name">{player.name}</strong>
                <span>{hint ? `Tipp: ${hint}` : 'Ohne Tipp'}</span>
              </p>
              {ballot.text === null ? (
                <p className={styles.guess}>Hat gepasst</p>
              ) : (
                <>
                  <p className={cx(styles.guess, 'name')} data-long={ballot.text.length > 22 || undefined}>
                    „{ballot.text}“
                  </p>
                  <div
                    className={styles.judge}
                    role="group"
                    aria-label={`Versuch von ${player.name}`}
                  >
                    {[true, false].map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        aria-pressed={accepted === value}
                        onClick={() =>
                          dispatch({
                            type: 'SET_ACCEPTED',
                            roundId,
                            playerId: player.id,
                            accepted: value,
                          })
                        }
                      >
                        {value ? 'Zählt' : 'Zählt nicht'}
                      </button>
                    ))}
                  </div>
                  <p className={styles.suggestion}>
                    {accepted === suggestion
                      ? `Vorschlag der App: ${suggestion ? 'Zählt' : 'Zählt nicht'}. Bei Tippfehlern entscheidet ihr.`
                      : 'Von euch anders entschieden als vorgeschlagen.'}
                  </p>
                </>
              )}
            </li>
          )
        })}
      </ul>

      <section className={styles.preview} aria-live="polite">
        <h2>Vorschau: {winnerTitle(evaluation.winner, impostors.length)}</h2>
        {deal.settings.scoring && (
          <ul>
            {players.map((player) => (
              <li key={player.id}>
                <span className="name">{player.name}</span>{' '}
                <strong className="tabular">+{evaluation.delta[player.id]}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className={styles.details}>
        <summary>
          Was wir noch gesagt hätten <ChevronDown size={20} aria-hidden="true" />
        </summary>
        <dl>
          {crew.map((player) => (
            <div key={player.id}>
              <dt className="name">{player.name}</dt>
              <dd className="name">{ballotOf(player.id).text ?? 'gepasst'}</dd>
            </div>
          ))}
        </dl>
      </details>

      {deal.settings.publicBallots && (
        <details className={styles.details}>
          <summary>
            Wer hat wen verdächtigt? <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <dl>
            {players.map((player) => (
              <div key={player.id}>
                <dt className="name">{player.name}</dt>
                <dd className="name">{joinNames(ballotOf(player.id).suspects.map(nameOf))}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  )
}
