import { ArrowRight, Check, Pause, Play, Plus, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/Dialog.tsx'
import { FitText } from '../components/FitText.tsx'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { SeatRing } from '../components/SeatRing.tsx'
import { Button } from '../components/ui.tsx'
import { stepKey, useGame } from '../game-context.ts'
import { displaySeconds, formatSeconds, remainingMs } from '../game/clock.ts'
import type { Clock, Player } from '../game/types.ts'
import { useNow, useStepLock } from '../hooks.ts'
import { playTimeUp, primeSound } from '../sound.ts'
import { RoundStatus } from './RoundStatus.tsx'
import styles from './Table.module.css'

/** Startsitz eines Umlaufs. Jeder weitere Umlauf beginnt einen Sitz später. */
function useSeats(lap = 1) {
  const { state } = useGame()
  const { players, round } = state
  const first = players.findIndex((player) => player.id === round!.deal.firstSpeakerId)
  const startIndex = (first + lap - 1) % players.length
  const at = (offset: number): Player => players[(startIndex + offset) % players.length]!
  return { players, startIndex, first: at(0), second: at(1), third: at(2) }
}

function Following({ second, third, left }: { second: Player; third: Player; left?: boolean }) {
  return (
    <p className={styles.following} data-left={left || undefined}>
      Danach{' '}
      <span>
        <strong className="name">{second.name}</strong>,
      </span>{' '}
      dann{' '}
      <span>
        <strong className="name">{third.name}</strong>.
      </span>{' '}
      Weiter im Uhrzeigersinn.
    </p>
  )
}

export function Starter({ lap = 1 }: { lap?: number }) {
  const seats = useSeats(lap)
  return (
    <div className={styles.starter}>
      <SeatRing players={seats.players} startIndex={seats.startIndex}>
        <FitText max={40} min={18} lines={3} as="span">
          {seats.first.name}
        </FitText>
        <span className={styles.begins}>fängt an</span>
      </SeatRing>
      <Following {...seats} />
    </div>
  )
}

export function TableReady({ onMenu }: { onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const { deal } = state.round!
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before="Alle Karten sind verdeckt"
      heading="Alle bereit? Gerät in die Mitte legen"
      actions={
        <Button
          variant="primary"
          wide
          onClick={() => dispatch({ type: 'BEGIN', roundId: deal.roundId })}
        >
          Los geht’s
        </Button>
      }
    >
      <Starter />
    </Screen>
  )
}

export function Talk({ onMenu }: { onMenu: () => void }) {
  const { state } = useGame()
  const { talk } = state.round!
  switch (talk.kind) {
    case 'laps':
      return <LapTalk lap={talk.lap} total={talk.total} onMenu={onMenu} />
    case 'timer':
      return <TimerTalk clock={talk.clock} onMenu={onMenu} />
    case 'free':
      return <FreeTalk onMenu={onMenu} />
    case 'cards':
      return null
  }
}

const SPEAKING_RULE = 'Jede Person sagt reihum genau ein neues Wort. Diskutiert wird erst danach.'

function LapTalk({ lap, total, onMenu }: { lap: number; total: number; onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  const step = `${stepKey(state)}:${lap}`
  const [asking, setAsking] = useState(false)
  const last = lap === total
  return (
    <Screen
      step={step}
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      heading={`Hinweisrunde ${lap} von ${total}`}
      after={
        lap === 1
          ? SPEAKING_RULE
          : 'Jetzt braucht jeder ein neues Wort. Bereits Gesagtes zählt nicht noch einmal.'
      }
      actions={
        <>
          <Button
            variant="primary"
            wide
            icon={last ? <ArrowRight size={22} aria-hidden="true" /> : <Check size={22} aria-hidden="true" />}
            onClick={() => dispatch({ type: 'LAP_DONE', roundId, lap })}
          >
            {last ? 'Zur Diskussion' : 'Umlauf fertig'}
          </Button>
          {!last && (
            <Button variant="quiet" wide onClick={() => setAsking(true)}>
              Gleich zur Diskussion
            </Button>
          )}
        </>
      }
    >
      <Starter lap={lap} />
      {asking && (
        <EarlyDialog
          text={
            total - lap === 1
              ? 'Eine Hinweisrunde steht noch aus.'
              : `${total - lap} Hinweisrunden stehen noch aus.`
          }
          onCancel={() => setAsking(false)}
        />
      )}
    </Screen>
  )
}

function EarlyDialog({ text, onCancel }: { text: string; onCancel: () => void }) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  return (
    <ConfirmDialog
      title="Schon zur Diskussion?"
      confirmLabel="Zur Diskussion"
      cancelLabel="Weiterspielen"
      onCancel={onCancel}
      onConfirm={() => dispatch({ type: 'FINISH_TALK', roundId, now: Date.now() })}
    >
      <p>{text} Ihr könnt von der Diskussion aus wieder zurück.</p>
    </ConfirmDialog>
  )
}

function TimerTalk({ clock, onMenu }: { clock: Clock; onMenu: () => void }) {
  const { state, dispatch, prefs } = useGame()
  const { deal } = state.round!
  const { roundId } = deal
  const locked = useStepLock(`${stepKey(state)}:${clock.status}`)
  const [asking, setAsking] = useState(false)
  const running = clock.status === 'running'
  const [now, refresh] = useNow(running)
  const seats = useSeats()
  const rest = remainingMs(clock, now)
  const total = deal.settings.talk.kind === 'timer' ? deal.settings.talk.seconds * 1000 : rest
  const expired = clock.status === 'expired'

  useEffect(() => {
    if (!running || rest > 0) return
    dispatch({ type: 'TIMER_EXPIRE', roundId, now })
    if (prefs.sound) playTimeUp()
  }, [running, rest, now, roundId, dispatch, prefs.sound])

  const start = () => {
    if (prefs.sound) primeSound()
    dispatch({ type: 'TIMER_START', roundId, now: refresh() })
  }
  const finish = () => dispatch({ type: 'FINISH_TALK', roundId, now: Date.now() })

  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      heading={<span className="name">{seats.first.name} fängt an</span>}
      after={<Following {...seats} left />}
      actions={
        <>
          {clock.status === 'idle' && (
            <Button
              variant="primary"
              wide
              locked={locked}
              icon={<Play size={22} aria-hidden="true" />}
              onClick={start}
            >
              Zeit starten
            </Button>
          )}
          {running && (
            <Button
              variant="primary"
              wide
              locked={locked}
              icon={<Pause size={22} aria-hidden="true" />}
              onClick={() => dispatch({ type: 'TIMER_PAUSE', roundId, now: refresh() })}
            >
              Pause
            </Button>
          )}
          {clock.status === 'paused' && (
            <Button
              variant="primary"
              wide
              locked={locked}
              icon={<Play size={22} aria-hidden="true" />}
              onClick={start}
            >
              Fortsetzen
            </Button>
          )}
          {expired ? (
            <>
              <Button
                variant="primary"
                wide
                locked={locked}
                icon={<ArrowRight size={22} aria-hidden="true" />}
                onClick={finish}
              >
                Zur Diskussion
              </Button>
              <Button
                wide
                locked={locked}
                icon={<Plus size={20} aria-hidden="true" />}
                onClick={() => dispatch({ type: 'TIMER_EXTEND', roundId, now: refresh() })}
              >
                30 Sekunden
              </Button>
            </>
          ) : (
            <Button variant="quiet" wide onClick={() => (running ? setAsking(true) : finish())}>
              Zur Diskussion
            </Button>
          )}
        </>
      }
    >
      <div className={styles.clock} data-status={clock.status}>
        <p className={styles.digits} role="timer" aria-live="off">
          {formatSeconds(displaySeconds(clock, now))}
        </p>
        <div className={styles.track} aria-hidden="true">
          <div style={{ transform: `scaleX(${Math.min(1, rest / total)})` }} />
        </div>
        <p className={styles.clockNote} role="status">
          {expired
            ? 'Zeit ist um · aktuellen Umlauf fertig sprechen'
            : clock.status === 'paused'
              ? 'Pause'
              : ''}
        </p>
        {!expired && clock.status !== 'paused' && (
          <p className={styles.clockNote}>
            Sprecht reihum so viele Umläufe, wie ihr schafft. Pro Person immer ein neues Wort.
          </p>
        )}
      </div>
      {asking && <EarlyDialog text="Die Zeit läuft noch." onCancel={() => setAsking(false)} />}
    </Screen>
  )
}

function FreeTalk({ onMenu }: { onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      heading="Ihr habt das Wort"
      after="Sprecht reihum je ein neues Wort. Wie viele Umläufe es werden, entscheidet ihr."
      actions={
        <Button
          variant="primary"
          wide
          onClick={() => dispatch({ type: 'FINISH_TALK', roundId, now: Date.now() })}
        >
          Wir sind fertig
        </Button>
      }
    >
      <Starter />
    </Screen>
  )
}

export function Discuss({ onMenu }: { onMenu: () => void }) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  const count = state.round!.deal.settings.impostorCount
  return (
    <Screen
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before="Diskussion"
      heading="Wer hat sich auffällig verhalten?"
      after="Nennt die Lösung noch nicht."
      actions={
        <>
          <Button
            variant="primary"
            wide
            onClick={() => dispatch({ type: 'OPEN_VOTE', roundId })}
          >
            Geheim abstimmen
          </Button>
          <Button
            variant="quiet"
            wide
            icon={<Undo2 size={20} aria-hidden="true" />}
            onClick={() => dispatch({ type: 'STEP_BACK', roundId })}
          >
            Zurück zum Gespräch
          </Button>
        </>
      }
    >
      <ul className={styles.tips}>
        <li>Fragt nach, wenn ein Wort zu allgemein klang.</li>
        <li>
          {count === 1
            ? 'Gesucht wird 1 Impostor. Alle Stimmen zählen, auch die des Impostors.'
            : `Gesucht werden ${count} Impostoren. Alle Stimmen zählen, auch die der Impostoren.`}
        </li>
        <li>Danach geht das Gerät noch einmal herum. Jede Person stimmt allein ab.</li>
      </ul>
    </Screen>
  )
}
