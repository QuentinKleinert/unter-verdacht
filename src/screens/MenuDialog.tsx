import { BookOpen, EyeOff, Flag, Megaphone } from 'lucide-react'
import { useState } from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog.tsx'
import { useGame } from '../game-context.ts'
import styles from './MenuDialog.module.css'

type Question = 'spoken' | 'peeked' | 'end'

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
}

/** Öffentliches Menü während einer Runde. In privaten Ansichten gibt es kein Menü. */
export function MenuDialog({ onClose }: { onClose: () => void }) {
  const { state, dispatch, openRules } = useGame()
  const [question, setQuestion] = useState<Question | null>(null)
  const roundId = state.round?.deal.roundId
  if (!roundId) return null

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
          if (question === 'end') dispatch({ type: 'END_GAME', reason: 'ended' })
          onClose()
        }}
      >
        <p>{text}</p>
      </ConfirmDialog>
    )
  }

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
        <li>
          <button type="button" onClick={() => setQuestion('spoken')}>
            <Megaphone size={22} aria-hidden="true" /> Wort verraten · Runde ersetzen
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setQuestion('peeked')}>
            <EyeOff size={22} aria-hidden="true" /> Karte mitgelesen · Runde ersetzen
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setQuestion('end')}>
            <Flag size={22} aria-hidden="true" /> Runde abbrechen und Partie beenden
          </button>
        </li>
      </ul>
    </Dialog>
  )
}
