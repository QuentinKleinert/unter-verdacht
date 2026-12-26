import { ArrowRight, Hand, Headphones } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { FitText } from '../components/FitText.tsx'
import { PrivateBar, PublicBar, Screen } from '../components/Screen.tsx'
import { ClosedHull, SecretCard } from '../components/SecretCard.tsx'
import { Button } from '../components/ui.tsx'
import { getCategoryOf, getWord } from '../data/catalog.ts'
import { stepKey, useGame } from '../game-context.ts'
import type { ActiveRound, Player } from '../game/types.ts'
import { RoundStatus } from './RoundStatus.tsx'
import styles from './Deal.module.css'

const IDLE_CLOSE_MS = 15_000

/** Neutrale Übergabe. Für Karten und Stimmzettel gleich, ohne jeden Hinweis auf Rollen. */
export function PrivacyGate({
  player,
  position,
  total,
  kind,
  onMenu,
  onBack,
}: {
  player: Player
  position: number
  total: number
  kind: 'card' | 'ballot'
  onMenu: () => void
  onBack?: () => void
}) {
  const { state, dispatch } = useGame()
  const roundId = state.round!.deal.roundId
  return (
    <Screen
      width="card"
      topbar={
        <PublicBar onMenu={onMenu}>
          <RoundStatus />
        </PublicBar>
      }
      before={`${kind === 'card' ? 'Karte' : 'Stimmzettel'} ${position} von ${total}`}
      heading={
        <>
          <span className={styles.handover}>Gib das Gerät an</span>{' '}
          <span className="visually-hidden">{player.name}</span>
        </>
      }
      actions={
        <>
          <Button
            variant="primary"
            wide
            onClick={() => dispatch({ type: 'OPEN_GATE', roundId, playerId: player.id })}
          >
            Ich bin {player.name}
          </Button>
          {onBack ? (
            <Button variant="quiet" wide onClick={onBack}>
              Zurück zur Diskussion
            </Button>
          ) : (
            <p className={styles.hint}>
              <Headphones size={18} aria-hidden="true" /> Bei Sprachausgabe bitte Kopfhörer verwenden
            </p>
          )}
        </>
      }
    >
      <ClosedHull kind={kind}>
        <span className={styles.labelSmall}>{kind === 'card' ? 'Geheime Karte' : 'Geheime Wahl'}</span>
        <FitText max={48} min={24} lines={2} as="span">
          {player.name}
        </FitText>
      </ClosedHull>
    </Screen>
  )
}

/** Inhalt der geöffneten Karte. Beide Rollen nutzen dieselbe Fläche, Farbe und Anordnung. */
export function SecretContent({ round, playerId }: { round: ActiveRound; playerId: string }) {
  const { deal } = round
  const isImpostor = deal.impostorIds.includes(playerId)
  const hint = deal.hintByImpostor[playerId] ?? null
  const main = isImpostor ? (hint ?? 'Kein Tipp') : getWord(deal.wordId).word
  const sentence = main.includes(' ') && main.length > 24
  return (
    <div className={styles.secret}>
      <p className={styles.role}>
        {isImpostor ? 'Impostor · Dein Tipp' : 'Crewmate · Dein Wort'}
      </p>
      {deal.settings.revealCategory && (
        <p className={styles.category}>Kategorie: {getCategoryOf(deal.wordId).label}</p>
      )}
      <FitText max={sentence ? 34 : 64} min={sentence ? 24 : 32} lines={sentence ? 5 : 2}>
        {main}
      </FitText>
      {isImpostor && hint === null && <p className={styles.extra}>Hör gut zu und bluffe.</p>}
    </div>
  )
}

export function DealPrivate({ player }: { player: Player }) {
  const { state, dispatch } = useGame()
  const [byTap, setByTap] = useState(false)
  const { phase } = state
  const round = state.round!
  const roundId = round.deal.roundId
  const open = phase.name === 'DEAL_PRIVATE' && phase.open
  const seen = phase.name === 'DEAL_PRIVATE' && phase.seen
  const playerId = player.id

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
    if (!open || !byTap) return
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
  }, [open, byTap, onClose])

  return (
    <Screen
      width="card"
      step={`${stepKey(state)}`}
      topbar={
        <PrivateBar>
          Karte {state.players.indexOf(player) + 1} von {state.players.length} · {player.name}
        </PrivateBar>
      }
      heading="Zieh die Karte hoch und halte sie fest"
      headingClass={styles.instruction}
      actions={
        <>
          <Button
            wide
            icon={<Hand size={20} aria-hidden="true" />}
            onClick={() => {
              setByTap(!open)
              if (open) onClose()
              else onOpen()
            }}
          >
            {open ? 'Verdecken' : 'Mit Tippen aufdecken'}
          </Button>
          <Button
            variant="primary"
            wide
            disabled={open || !seen}
            icon={<ArrowRight size={22} aria-hidden="true" />}
            onClick={() => dispatch({ type: 'PASS', roundId, playerId })}
          >
            Verdeckt weitergeben
          </Button>
        </>
      }
    >
      <SecretCard
        open={open}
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
