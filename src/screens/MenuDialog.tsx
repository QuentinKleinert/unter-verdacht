import { BookOpen, EyeOff, Flag, Megaphone, Shuffle, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog.tsx'
import { useGame } from '../game-context.ts'
import { isCardsOnly } from '../game/reducer.ts'
import styles from './MenuDialog.module.css'

type Question = 'spoken' | 'peeked' | 'end' | 'redeal' | 'lobby'

const questions: Record<Question, { title: string; text: string; confirm: string }> = {
  spoken: {
    title: 'Wort verraten?',
    text: 'Diese Runde wird ersetzt. Eure Punkte bleiben unverändert, das Wort kommt nicht noch einmal.',
    confirm: 'Runde ersetzen',
  },
  peeked: {
    title: 'Karte mitgelesen?',
    text: 'Diese Runde wird ersetzt. Eure Punkte bleiben unverändert, alle Karten werden neu verteilt.',
    confirm: 'Runde ersetzen',
  },
  end: {
    title: 'Partie beenden?',
    text: 'Die laufende Runde zählt nicht. Bereits gewertete Runden bleiben erhalten.',
    confirm: 'Partie beenden',
  },
  redeal: {
    title: 'Neu austeilen?',
    text: 'Alle bekommen neue Karten. Das alte Wort kommt nicht noch einmal.',
    confirm: 'Neu austeilen',
  },
  lobby: {
    title: 'Zurück zur Lobby?',
    text: 'Namen und Einstellungen bleiben erhalten. Dort könnt ihr auch Personen oder Tipps ändern.',
    confirm: 'Zur Lobby',
  },
}

/** Öffentliches Menü während einer Runde. In privaten Ansichten gibt es kein Menü. */
export function MenuDialog({ onClose }: { onClose: () => void }) {
  const { state, dispatch, openRules, startRound } = useGame()
  const [question, setQuestion] = useState<Question | null>(null)
  const roundId = state.round?.deal.roundId
  if (!roundId) return null
  const cardsOnly = isCardsOnly(state.settings)
  const dealing = 'index' in state.phase

  if (question) {
    const { title, text, confirm } = questions[question]
    return (
      <ConfirmDialog
        key={question}
        title={title}
        confirmLabel={confirm}
        cancelLabel="Weiterspielen"
        onCancel={onClose}
        onConfirm={() => {
          dispatch({ type: 'VOID_ROUND', roundId })
          if (question === 'end' || question === 'lobby') dispatch({ type: 'END_GAME', reason: 'ended' })
          if (question === 'redeal') startRound('NEXT_ROUND')
          onClose()
        }}
      >
        <p>{text}</p>
      </ConfirmDialog>
    )
  }

  const entries: { question: Question; label: string; icon: ReactNode }[] = cardsOnly
    ? [
        ...(dealing
          ? [
              {
                question: 'redeal' as const,
                label: 'Karte mitgelesen · Neu austeilen',
                icon: <Shuffle size={22} aria-hidden="true" />,
              },
            ]
          : []),
        {
          question: 'lobby',
          label: 'Zur Lobby · Gruppe oder Regeln ändern',
          icon: <Users size={22} aria-hidden="true" />,
        },
      ]
    : [
        {
          question: 'spoken',
          label: 'Wort verraten · Runde ersetzen',
          icon: <Megaphone size={22} aria-hidden="true" />,
        },
        {
          question: 'peeked',
          label: 'Karte mitgelesen · Runde ersetzen',
          icon: <EyeOff size={22} aria-hidden="true" />,
        },
        {
          question: 'end',
          label: 'Runde abbrechen und Partie beenden',
          icon: <Flag size={22} aria-hidden="true" />,
        },
      ]

  return (
    <Dialog title="Menü" onClose={onClose} size="small">
      <ul className={styles.menu}>
        <li>
          <button
            type="button"
            onClick={() => {
              onClose()
              openRules()
            }}
          >
            <BookOpen size={22} aria-hidden="true" /> Regeln
          </button>
        </li>
        {entries.map(({ question: next, label, icon }) => (
          <li key={next}>
            <button type="button" onClick={() => setQuestion(next)}>
              {icon} {label}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
