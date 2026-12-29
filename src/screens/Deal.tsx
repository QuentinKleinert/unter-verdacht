import { ArrowRight, Headphones } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FitText } from '../components/FitText.tsx'
import { PublicBar, Screen } from '../components/Screen.tsx'
import { SecretCard } from '../components/SecretCard.tsx'
import { Button } from '../components/ui.tsx'
import { getCategoryOf, getWord } from '../data/catalog.ts'
import { useGame } from '../game-context.ts'
import type { ActiveRound, Player } from '../game/types.ts'
import { useStepLock } from '../hooks.ts'
import { RoundStatus } from './RoundStatus.tsx'
import styles from './Deal.module.css'

const IDLE_CLOSE_MS = 15_000

/**
 * Inhalt der geöffneten Karte. Die Rolle steht groß darüber. Beide Rollen nutzen dieselbe Fläche,
 * Farbe und Anordnung, damit ein Blick aus der Ferne nichts verrät.
 */
export function SecretContent({ round, playerId }: { round: ActiveRound; playerId: string }) {
  const { deal } = round
  const isImpostor = deal.impostorIds.includes(playerId)
  const hint = deal.hintByImpostor[playerId] ?? null
  const main = isImpostor ? (hint ?? 'Kein Tipp') : getWord(deal.wordId).word
  const sentence = main.includes(' ') && main.length > 24
  return (
    <div className={styles.secret} data-sentence={sentence || undefined}>
      <p className={styles.role}>{isImpostor ? 'Impostor' : 'Crewmate'}</p>
      <div className={styles.meta}>
        <p>{isImpostor ? 'Dein Tipp' : 'Dein Wort'}</p>
        {deal.settings.revealCategory && (
          <p className={styles.category}>
            <span>Kategorie: </span>
            {getCategoryOf(deal.wordId).label}
          </p>
        )}
      </div>
      <FitText max={sentence ? 34 : 64} min={sentence ? 24 : 32} lines={sentence ? 5 : 2}>
        {main}
      </FitText>
      {isImpostor && hint === null && <p className={styles.extra}>Hör gut zu und bluffe.</p>}
    </div>
  )
}

/**
 * Übergabe und Karte in einem: Der Name liegt auf dem Deckel, die Person zieht ihn direkt hoch.
 * Während der Finger zieht, ändert sich am Aufbau nichts, damit die Karte nicht unter ihm wegrutscht.
 */
export function DealCard({
  player,
  position,
  total,
  onMenu,
}: {
  player: Player
  position: number
  total: number
  onMenu: () => void
}) {
  const { state, dispatch } = useGame()
  const { phase } = state
  const round = state.round!
  const { roundId } = round.deal
  const playerId = player.id
  const open = phase.name === 'DEAL_PRIVATE'
  const seen = (phase.name === 'DEAL_GATE' || phase.name === 'DEAL_PRIVATE') && phase.seen
  const [byTap, setByTap] = useState(false)
  const openByTap = open && byTap
  // Ziehen ist Absicht, ein Tap beim Überreichen vielleicht nicht. Tippen fragt deshalb einmal nach.
  const [asking, setAsking] = useState(false)

  const locked = useStepLock(`${asking}:${openByTap}:${seen}`)
  const mainButton = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)

  const onOpen = useCallback(
    () => dispatch({ type: 'CARD_OPEN', roundId, playerId }),
    [dispatch, roundId, playerId],
  )
  const onClose = useCallback(
    () => dispatch({ type: 'CARD_CLOSE', roundId, playerId }),
    [dispatch, roundId, playerId],
  )

  // Per Tippen geöffnet bleibt die Karte ohne Berührung höchstens 15 Sekunden offen.
  useEffect(() => {
    if (!openByTap) return
    let timer = setTimeout(onClose, IDLE_CLOSE_MS)
    const restart = () => {
      clearTimeout(timer)
      timer = setTimeout(onClose, IDLE_CLOSE_MS)
    }
    document.addEventListener('pointerdown', restart)
    document.addEventListener('keydown', restart)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerdown', restart)
      document.removeEventListener('keydown', restart)
    }
  }, [openByTap, onClose])

  // Nach einer Pause hält vielleicht jemand anderes das Gerät. Dann wird neu gefragt.
  useEffect(() => {
    const reset = () => {
      if (document.visibilityState === 'hidden') setAsking(false)
    }
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])

  // Die kurze Sperre nimmt dem Knopf den Fokus. Danach bekommt ihn der nächste Schritt zurück.
  useEffect(() => {
    if (!openByTap) return
    const request = () => {
      refocus.current = true
    }
    request()
    return request
  }, [openByTap])
  useEffect(() => {
    if (locked || !refocus.current) return
    refocus.current = false
    mainButton.current?.focus({ preventScroll: true })
  }, [locked])

  const tapToOpen = () => {
    setByTap(true)
    onOpen()
  }

  const mainAction = () => {
    if (openByTap) {
      return (
        <Button
          ref={mainButton}
          wide
          className={styles.main}
          locked={locked}
          onClick={onClose}
        >
          Verdecken
        </Button>
      )
    }
    if (seen) {
      return (
        <Button
          ref={mainButton}
          variant="primary"
          wide
          disabled={open}
          locked={locked}
          icon={<ArrowRight size={22} aria-hidden="true" />}
          onClick={() => dispatch({ type: 'PASS', roundId, playerId })}
        >
          Verdeckt weitergeben
        </Button>
      )
    }
    if (asking) {
      return (
        <Button
          ref={mainButton}
          variant="primary"
          wide
          disabled={open}
          locked={locked}
          onClick={tapToOpen}
        >
          Ja, ich bin {player.name}
        </Button>
      )
    }
    return <p className={styles.how}>Festhalten zum Lesen, loslassen zum Verdecken</p>
  }

  const secondAction = () => {
    if (openByTap) return <p className={styles.hint}>Verdeckt sich nach 15 Sekunden von selbst</p>
    if (asking && !seen) {
      return (
        <p className={styles.hint}>
          <span>
            <Headphones size={18} aria-hidden="true" /> Bei Sprachausgabe bitte Kopfhörer verwenden
          </span>
        </p>
      )
    }
    return (
      <Button
        variant="quiet"
        wide
        disabled={open}
        onClick={() => {
          if (seen) {
            tapToOpen()
          } else {
            refocus.current = true
            setAsking(true)
          }
        }}
      >
        Mit Tippen aufdecken
      </Button>
    )
  }

  return (
    <Screen
      width="card"
      topbar={
        <PublicBar
          onMenu={() => {
            onClose()
            onMenu()
          }}
        >
          <RoundStatus />
        </PublicBar>
      }
      before={`Karte ${position} von ${total}`}
      heading={
        seen ? (
          'Gemerkt? Dann weiter'
        ) : (
          <>
            Gib das Gerät an <span className="visually-hidden">{player.name}</span>
          </>
        )
      }
      headingClass={styles.handover}
      actions={
        <>
          {mainAction()}
          {secondAction()}
        </>
      }
    >
      <SecretCard
        open={open}
        grip={open ? (byTap ? '' : 'Festhalten') : 'Hochziehen'}
        label={
          <>
            <span className={styles.labelSmall}>Geheime Karte</span>
            <FitText max={48} min={24} lines={2} as="span">
              {player.name}
            </FitText>
          </>
        }
        onOpen={() => {
          setByTap(false)
          onOpen()
        }}
        onClose={onClose}
        renderSecret={() => <SecretContent round={round} playerId={playerId} />}
      />
    </Screen>
  )
}
